"""Offline test fixtures. Never read service credentials or a Kubernetes context."""
import os
from pathlib import Path
import sys
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import yaml
from scripts import tekron_preflight as check


class Preflight(unittest.TestCase):
    def setUp(self):
        metadata = patch.object(check, 'correct_command', return_value=True)
        metadata.start()
        self.addCleanup(metadata.stop)
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.bin = Path(root.name)
        for name in ('api', 'worker'):
            (self.bin / name).write_bytes(b'go1.synthetic')
        self.load('staging')

    def load(self, target):
        self.target = target
        rendered = subprocess.check_output([check.ROOT / 'scripts/render-tekron-release.sh', target, 'a' * 40])
        self.docs = list(yaml.safe_load_all(rendered))
        self.containers = {}
        for doc in self.docs:
            if doc['kind'] == 'Deployment':
                container = doc['spec']['template']['spec']['containers'][0]
                self.containers[container['name']] = container
        site = check.ORIGINS[target][0]
        self.env = dict(WEB_APP_URL=site, API_INTERNAL_URL=site, NEXT_PUBLIC_API_URL=site, ALLOWED_ORIGINS=site,
                        GOOGLE_CALLBACK_URL=site + '/auth/google/callback', GOOGLE_CLIENT_ID='synthetic',
                        GOOGLE_CLIENT_SECRET='synthetic', EXPO_ACCESS_TOKEN='fixture-only',
                        EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID='synthetic', EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID='ios',
                        DIRECT_DATABASE_URL='postgresql://nst_app:local@direct.invalid/events?sslmode=require', EXPO_PUBLIC_WEB_APP_URL=site,
                        EXPO_PUBLIC_API_URL=site, EMAIL_MODE='ses', AWS_REGION='ap-south-1',
                        AWS_SES_FROM_EMAIL='qa@example.invalid', PAYMENTS_MODE='off',
                        DATABASE_URL='postgresql://nst_app:local@db.invalid/events?sslmode=require',
                        WORKER_DATABASE_URL='postgresql://nst_worker:local@db.invalid/events?sslmode=require')
        for key in ('JWT_SECRET', 'COOKIE_SECRET', 'METRICS_TOKEN', 'AUTH_EVENTS_IP_PEPPER'):
            self.env[key] = key * 4

    def result(self, **kwargs):
        return check.inspect(self.target, self.docs, {**self.env, **kwargs}, self.bin)

    def test_synthetic_overlays(self):
        self.assertEqual(self.result(), (set(), set()))
        self.load('production')
        self.assertEqual(self.result(), (set(), set()))
        for mode in ('test', 'fake'):
            self.assertIn('PAYMENTS_MODE', self.result(PAYMENTS_MODE=mode)[1])
        self.assertIn('EMAIL_MODE', self.result(EMAIL_MODE='noop')[1])

    def test_missing_distinct_from_invalid(self):
        missing, invalid = self.result(PAYMENTS_MODE='test', METRICS_TOKEN='')
        self.assertEqual(missing, {'METRICS_TOKEN', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'})
        self.assertFalse(invalid)
        self.assertIn('PAYMENTS_MODE', self.result(PAYMENTS_MODE='live')[1])

    def test_unsafe_settings(self):
        for key, value in dict(EXPO_PUBLIC_API_URL='http://localhost', NEXT_PUBLIC_API_URL=check.ORIGINS['production'][0],
                               WEB_APP_URL='https://unapproved.invalid', GOOGLE_CALLBACK_URL='https://wrong.invalid',
                               WORKER_DATABASE_URL=self.env['DATABASE_URL'], DATABASE_URL='postgres://bad',
                               COOKIE_SECRET=self.env['JWT_SECRET'], METRICS_TOKEN='placeholder',
                               ALLOW_INSECURE_COOKIES_LOCAL_DEV='true', EXPO_PUBLIC_TICKET_SECRET='sensitive').items():
            with self.subTest(key=key):
                self.assertTrue(self.result(**{key: value})[1])

    def test_manifest_and_tagged_binary(self):
        self.containers['api']['image'] = 'local:latest'
        self.containers['worker']['env'] = [{'name': 'METRICS_TOKEN', 'value': 'sensitive'}]
        self.containers['api']['readinessProbe']['httpGet']['path'] = '/wrong'
        (self.bin / 'worker').write_bytes(b'go1.synthetic TEKRON_QA_DIR')
        with patch.object(check, 'migration_fingerprint', return_value='changed'):
            _, bad = self.result()
        self.assertEqual(bad, {'api image', 'worker secret references', 'api readinessProbe',
                               'worker binary', 'migration manifest'})

    def test_release_revision_and_images(self):
        self.assertEqual(check.inspect('staging', self.docs, self.env, self.bin, 'a' * 40), (set(), set()))
        _, invalid = check.inspect('staging', self.docs, self.env, self.bin, 'b' * 40)
        self.assertEqual(invalid, {'api revision', 'worker revision'})
        self.containers['api']['image'] = 'ghcr.io/nst-sdc/nst-go-api:' + 'b' * 40
        self.assertIn('mixed release images', self.result()[1])
        for role, value in [('api', '1'), ('worker', '2')]:
            self.containers[role]['image'] = f'ghcr.io/nst-sdc/nst-go-{role}@sha256:' + value * 64
        self.assertEqual(self.result(), (set(), set()))
        self.containers['api']['image'] = 'ghcr.io/nst-sdc/nst-go-api@sha256:' + '0' * 64
        self.assertIn('api image', self.result()[1])

    def test_requires_runtime_and_mobile_settings(self):
        for name in self.env:
            with self.subTest(name=name):
                missing, _ = self.result(**{name: ''})
                self.assertIn(name, missing)
        self.assertIn('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID',
                      self.result(EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID='other')[1])
        self.assertIn('privileged fixture configuration', self.result(ADMIN_DATABASE_URL='fixture')[1])

    def test_database_roles_and_listener(self):
        for value in (self.env['DATABASE_URL'], self.env['WORKER_DATABASE_URL'],
                      'postgres://nst_app:local@localhost/events?sslmode=require',
                      'postgres://nst_app:local@db.invalid/other?sslmode=require',
                      'postgres://nst_app:local@db.invalid/events?sslmode=disable',
                      'postgres://nst_app:local@db.invalid/events?sslmode=require&sslmode=disable'):
            self.assertTrue(self.result(DIRECT_DATABASE_URL=value)[1])
        self.assertEqual(self.result(DATABASE_URL=self.env['DATABASE_URL'] + '&schema=public'), (set(), set()))

    def test_listener_service_and_replicas(self):
        self.containers['worker']['ports'][0]['containerPort'] = 9999
        for obj in self.docs:
            if obj['kind'] == 'Deployment' and obj['metadata']['name'] == 'nst-api':
                obj['spec']['replicas'] += 1
        self.assertEqual(self.result()[1], {'worker service port', 'RATE_LIMIT_REPLICAS'})

    def test_renderer_rejects_unresolved_input(self):
        for value in ('latest', 'commit-sha', 'abcd', '0' * 40, 'g' * 40):
            result = subprocess.run([check.ROOT / 'scripts/render-tekron-release.sh', 'staging', value],
                                    capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(result.stdout)

    def test_cli_does_not_echo_values(self):
        root = self.bin
        manifest = root / 'example.yaml'
        manifest.write_text(yaml.safe_dump_all(self.docs))
        canary = 'sensitive-fixture-do-not-print'
        result = subprocess.run([sys.executable, '-B', check.ROOT / 'scripts/tekron_preflight.py',
                                 'staging', manifest, self.bin],
                                env={'PATH': os.environ['PATH'], 'DATABASE_URL': canary},
                                text=True, capture_output=True)
        self.assertEqual(result.returncode, 1)
        self.assertIn('BLOCKED missing inputs', result.stdout)
        self.assertIn('FAIL invalid settings', result.stdout)
        self.assertNotIn(canary, result.stdout + result.stderr)
