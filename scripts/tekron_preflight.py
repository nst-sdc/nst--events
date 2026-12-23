#!/usr/bin/env python3
"""Offline check of a rendered deployment and its effective, privately supplied settings."""
import argparse
import hashlib
import ipaddress
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import urlsplit, parse_qs

import yaml

ROOT = Path(__file__).resolve().parents[1]
ORIGINS = {
    'staging': ('https://staging-events.nstsdc.org',),
    'production': ('https://events.nstsdc.org', 'https://api.nst-events.nstsdc.org'),
}
SENSITIVE = set(('DATABASE_URL DIRECT_DATABASE_URL WORKER_DATABASE_URL JWT_SECRET COOKIE_SECRET '
                 'AUTH_EVENTS_IP_PEPPER METRICS_TOKEN GOOGLE_CLIENT_SECRET RAZORPAY_KEY_SECRET '
                 'RAZORPAY_WEBHOOK_SECRET PAYMENT_WEBHOOK_SECRET AWS_SECRET_ACCESS_KEY EXPO_ACCESS_TOKEN').split())


def migration_fingerprint():
    digest = hashlib.sha256()
    files = sorted(ROOT.glob('packages/database/prisma/migrations/*/migration.sql'))
    for path in files:
        digest.update(path.parent.name.encode() + b'\0' + hashlib.sha256(path.read_bytes()).digest())
    return f'{len(files)} {digest.hexdigest()}'


def correct_command(path, role):
    result = subprocess.run(['go', 'version', '-m', str(path.resolve())], capture_output=True, timeout=10)
    expected = b'path\tgithub.com/nst-sdc/nst--events/services/backend/cmd/' + role.encode()
    return result.returncode == 0 and expected in (line.strip() for line in result.stdout.splitlines())


def database_endpoint(value, role):
    url = urlsplit(value)
    query = parse_qs(url.query, keep_blank_values=True, strict_parsing=True)
    host = url.hostname
    if (url.scheme not in ('postgres', 'postgresql') or url.username != role
            or not url.password or not host or not re.fullmatch(r'/[^/]+', url.path)
            or url.fragment or url.port == 0 or any(c.isspace() for c in value)
            or host.rstrip('.').endswith(('.localhost', '.localdomain')) or host.rstrip('.') == 'localhost'
            or set(query) - {'sslmode', 'sslrootcert', 'application_name', 'schema'}
            or query.get('schema', ['public']) != ['public']
            or query.get('sslmode') not in (['require'], ['verify-ca'], ['verify-full'])):
        raise ValueError('invalid connection settings')
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        address = None
    if address and (address.is_loopback or address.is_unspecified):
        raise ValueError('local database endpoint')
    return host, url.port or 5432, url.path


def inspect(target, documents, environment, binaries, revision=None):
    missing, invalid = set(), set()
    origins = ORIGINS[target]
    namespace = 'nst-events-staging' if target == 'staging' else 'nst-events'
    resources = {}
    for obj in filter(None, documents):
        kind, meta = obj['kind'], obj['metadata']
        key = (kind, meta['name'])
        if key in resources or meta.get('namespace') != namespace:
            invalid.add('resource identity')
        resources[key] = obj
        if kind == 'Secret' or (kind == 'ConfigMap' and
                                (SENSITIVE.intersection(obj.get('data', {})) or obj.get('binaryData'))):
            invalid.add('plaintext secret material')
    config = resources.get(('ConfigMap', 'nst-go-config'), {}).get('data', {})
    if not config:
        invalid.add('nst-go-config')
    settings = dict(environment)
    for key, value in config.items():
        if key in settings and settings[key] != value:
            invalid.add('config override')
        settings[key] = value

    def require(name, predicate=bool):
        value = settings.get(name, '').strip()
        if not value:
            missing.add(name)
        elif not predicate(value) or re.search(r'change-?me|dev-secret|example-secret|placeholder|supersecret', value, re.I):
            invalid.add(name)
        return value

    for key in ('ALLOW_INSECURE_COOKIES_LOCAL_DEV', 'ENABLE_STORE_REVIEWER_LOGIN', 'JWT_ALLOW_LEGACY_ISSUERLESS',
                'ATTENDANCE_OFFLINE_SYNC_ENABLED'):
        require(key, lambda v: v == 'false')
    require('NODE_ENV', lambda v: v == 'production')
    web = require('WEB_APP_URL', lambda v: v == origins[0])
    api = require('NEXT_PUBLIC_API_URL', lambda v: v in origins)
    require('API_INTERNAL_URL', lambda v: v in origins or v == 'http://nst-api-service.' + namespace + '.svc.cluster.local')
    require('EXPO_PUBLIC_API_URL', lambda v: v in origins and (not api or api == v))
    require('EXPO_PUBLIC_WEB_APP_URL', lambda v: v == origins[0])
    require('ALLOWED_ORIGINS', lambda v: origins[0] in v.split(',') and set(v.split(',')) <= set(origins))
    require('GOOGLE_CALLBACK_URL', lambda v: v in [o + '/auth/google/callback' for o in origins])
    google = require('GOOGLE_CLIENT_ID')
    # Native login requests an ID token for the server's OAuth audience.
    require('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID', lambda v: not google or v == google)
    require('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID')
    require('EXPO_ACCESS_TOKEN')
    require('GOOGLE_CLIENT_SECRET')
    secrets = [require(key, lambda v: len(v) >= 32) for key in
               ('JWT_SECRET', 'COOKIE_SECRET', 'METRICS_TOKEN', 'AUTH_EVENTS_IP_PEPPER')]
    if len(set(filter(bool, secrets))) != sum(map(bool, secrets)):
        invalid.add('reused secrets')
    if settings.get('ADMIN_DATABASE_URL'):
        invalid.add('privileged fixture configuration')
    if settings.get('AUTH_EVENTS_IP_PEPPER') == 'nst-events-auth-ip-pepper-default-salt':
        invalid.add('AUTH_EVENTS_IP_PEPPER')
    if settings.get('TEKRON_QA_DIR'):
        invalid.add('QA setting')
    if any(k.startswith(('NEXT_PUBLIC_', 'EXPO_PUBLIC_')) and k.endswith(tuple(SENSITIVE | {'ACCESS_TOKEN', 'TICKET_SECRET'})) for k in settings):
        invalid.add('public secret configuration')
    endpoints = {}
    for name, role in [('DATABASE_URL', 'nst_app'), ('WORKER_DATABASE_URL', 'nst_worker'),
                       ('DIRECT_DATABASE_URL', 'nst_app')]:
        value = require(name)
        if value:
            try:
                endpoints[name] = database_endpoint(value, role)
            except ValueError:
                invalid.add(name)
    if len({v[2] for v in endpoints.values()}) > 1:
        invalid.add('database name mismatch')
    if ('DATABASE_URL' in endpoints and 'WORKER_DATABASE_URL' in endpoints
            and endpoints['DATABASE_URL'] != endpoints['WORKER_DATABASE_URL']):
        invalid.add('database target mismatch')
    if ('DATABASE_URL' in endpoints and 'DIRECT_DATABASE_URL' in endpoints
            and endpoints['DATABASE_URL'] == endpoints['DIRECT_DATABASE_URL']):
        invalid.add('direct listener must bypass transaction pool')
    mode = require('PAYMENTS_MODE', lambda v: v in ('off', 'test' if target == 'staging' else 'live'))
    if mode in ('test', 'live'):
        require('RAZORPAY_KEY_ID', lambda v: v.startswith('rzp_' + mode + '_'))
        require('RAZORPAY_KEY_SECRET')
        webhook = require('RAZORPAY_WEBHOOK_SECRET')
        if settings.get('PAYMENT_WEBHOOK_SECRET', webhook) != webhook:
            invalid.add('webhook configuration conflict')
    email = require('EMAIL_MODE', lambda v: v == 'ses' or (target == 'staging' and v == 'noop'))
    if settings.get('MAILER_MODE', email) != email:
        invalid.add('mailer configuration conflict')
    if email == 'ses':
        require('AWS_REGION')
        require('AWS_SES_FROM_EMAIL', lambda v: bool(re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', v)))
    ingress = resources.get(('Ingress', 'nst-events-ingress'), {})
    hosts = {'https://' + rule['host'] for rule in ingress.get('spec', {}).get('rules', [])}
    if not hosts or not hosts <= set(origins) or not set(filter(bool, (web, api))) <= hosts:
        invalid.add('ingress hosts')
    tags = set()
    for role in ('api', 'worker'):
        deployment = resources.get(('Deployment', 'nst-' + role), {})
        spec = deployment.get('spec', {}).get('template', {}).get('spec', {})
        containers = spec.get('containers', [])
        if len(containers) != 1 or containers[0]['name'] != role:
            invalid.add(role + ' deployment')
            continue
        container = containers[0]
        match = re.fullmatch(r'ghcr\.io/nst-sdc/nst-go-' + role +
                             r'(?::([0-9a-f]{40})|@sha256:([0-9a-f]{64}))', container['image'])
        if not match or not (match[1] or match[2]).strip('0'):
            invalid.add(role + ' image')
        else:
            tags.add(match[1])
            if revision is not None and match[1] != revision:
                invalid.add(role + ' revision')
        port = require('PORT' if role == 'api' else 'WORKER_PORT')
        http = [p['containerPort'] for p in container.get('ports', []) if p.get('name') == 'http']
        service = resources.get(('Service', 'nst-' + role + '-service'), {}).get('spec', {})
        expected_port = 80 if role == 'api' else 3002
        ports = [p['port'] for p in service.get('ports', []) if p.get('targetPort') == 'http']
        if len(http) != 1 or str(http[0]) != port or ports != [expected_port]:
            invalid.add(role + ' service port')
        if role == 'api' and require('RATE_LIMIT_REPLICAS') != str(deployment['spec'].get('replicas', 1)):
            invalid.add('RATE_LIMIT_REPLICAS')
        expected = [{'configMapRef': {'name': 'nst-go-config'}}, {'secretRef': {'name': 'nst-' + role + '-secrets'}}]
        metrics = {'name': 'METRICS_TOKEN', 'valueFrom': {'secretKeyRef': {'name': 'nst-api-secrets', 'key': 'METRICS_TOKEN'}}}
        if container.get('envFrom') != expected or container.get('env', []) != ([metrics] if role == 'worker' else []):
            invalid.add(role + ' secret references')
        for probe, path in [('startupProbe', '/ready'), ('readinessProbe', '/ready'), ('livenessProbe', '/health')]:
            action = container.get(probe, {}).get('httpGet', {})
            if action.get('path') != path or action.get('port') != 'http':
                invalid.add(role + ' ' + probe)
        binary = binaries / role
        if not binary.is_file() or not binary.stat().st_size:
            missing.add(role + ' build')
        else:
            data = binary.read_bytes()
            if not correct_command(binary, role) or any(x in data for x in (b'TEKRON_QA_DIR', b'TestInteractiveTekron', b'QA ready on loopback')):
                invalid.add(role + ' binary')
    if len(tags) > 1:
        invalid.add('mixed release images')
    if migration_fingerprint() != (ROOT / 'scripts/tekron-migrations.sha256').read_text().strip():
        invalid.add('migration manifest')
    return missing, invalid


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('target', choices=ORIGINS)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('binaries', type=Path)
    parser.add_argument('--revision', help='require both SHA-tagged images to match this reviewed commit')
    args = parser.parse_args()
    try:
        missing, invalid = inspect(args.target, yaml.safe_load_all(args.manifest.read_text()), os.environ, args.binaries, args.revision)
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError, AttributeError, yaml.YAMLError):
        print('FAIL unreadable or malformed inputs')
        return 1
    if missing:
        print('BLOCKED missing inputs', ', '.join(sorted(missing)))
    if invalid:
        print('FAIL invalid settings', ', '.join(sorted(invalid)))
    if not (missing or invalid):
        print('PASS offline configuration only')
    return 1 if invalid else 2 if missing else 0


if __name__ == '__main__':
    sys.exit(main())
