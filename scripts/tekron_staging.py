"""Prepare the frozen M7 context or render staging YAML offline. Never apply it."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile

import yaml

if __package__:
    from . import tekron_preflight as check
else:
    import tekron_preflight as check

ROOT = check.ROOT
BASE = ROOT / "infrastructure/kubernetes/go/base"
STAGE = ROOT / "infrastructure/tekron-staging"
NS = "nst-events-staging"
BUSYBOX = "sha256:b7f3d86d6e84fc17718c48bcde1450807faa2d56704205c697b4bd5df7b9e29f"
INVENTORY = "3948e442b8f29da2ca75a01e128c522e2ebbdbd663bfa7807f42aa631a473022"
CONTEXT = "ed705fa434752eca6be32f2c283d93470210327e60a874bdec81c2ac3d5bf3dc"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def pack(output):
    # Never send the repository, ignored paths or CI workspace to Docker.
    manifest = (ROOT / "docs/tekron-m7-evidence/context.jsonl").read_bytes()
    if sha(manifest) != INVENTORY:
        raise ValueError("unreviewed inventory")
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w", format=tarfile.GNU_FORMAT) as archive:
        for line in manifest.splitlines():
            name, mode, digest = json.loads(line)
            path = ROOT / name
            if path.resolve() != path or not path.is_file():
                raise ValueError("unexpected context path")
            data = path.read_bytes()
            actual_mode = "755" if path.stat().st_mode & 0o111 else "644"
            if sha(data) != digest or actual_mode != mode:
                raise ValueError("changed build input")
            member = tarfile.TarInfo(name)
            member.size, member.mode = len(data), int(mode, 8)
            archive.addfile(member, io.BytesIO(data))
    if sha(buffer.getvalue()) != CONTEXT:
        raise ValueError("context mismatch")
    with output.open("xb") as dest:
        dest.write(buffer.getvalue())


def validate_inputs(values):
    shape = yaml.safe_load((STAGE / "inputs.example.yaml").read_text())
    if values.keys() != shape.keys() or values["images"].keys() != shape["images"].keys():
        raise ValueError("incorrect staging input keys")
    images = values["images"].values()
    if len(set(images)) != 4 or any(not re.fullmatch(r"sha256:[0-9a-f]{64}", d)
                                    or not d[7:].strip("0") for d in images):
        raise ValueError("require four distinct immutable image digests")
    for key, value in values.items():
        if key == "images":
            continue
        if key == "testEmailDomains":
            if not all(re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,}", v) for v in value.split(",")):
                raise ValueError("invalid test domains")
        elif not re.fullmatch(r"[a-z0-9](?:[a-z0-9.-]{0,61}[a-z0-9])?", value):
            raise ValueError("invalid or missing staging setting")
    for field in ("gatewayNamespace", "monitorNamespace"):
        if values[field] in ("default", "nst-events", NS, "kube-system") or "." in values[field]:
            raise ValueError("dedicated peer namespace required")


def selector(app):
    return {"matchLabels": {"app": app}}


def peer(app, namespace=None):
    result = {"podSelector": selector(app)}
    if namespace:
        result["namespaceSelector"] = {"matchLabels": {"kubernetes.io/metadata.name": namespace}}
    return result


def rule(direction, targets, port):
    return {direction: targets, "ports": [{"protocol": "TCP", "port": port}]}


def policies(values):
    gateway = peer(values["gatewayApp"], values["gatewayNamespace"])
    monitor = peer(values["monitorApp"], values["monitorNamespace"])
    api, web, worker, pool, db, job = (peer("nst-" + key) for key in
                                     ("api", "dashboard", "worker", "pgbouncer", "postgres", "migration"))
    dns = {"namespaceSelector": {"matchLabels": {"kubernetes.io/metadata.name": "kube-system"}},
           "podSelector": {"matchLabels": {"k8s-app": "kube-dns"}}}
    dns_rule = {"to": [dns], "ports": [{"protocol": proto, "port": 53} for proto in ("UDP", "TCP")]}
    # Replace the base policies entirely. A second policy cannot cancel a 443 allow.
    flows = {
        "api": ([rule("from", [gateway, monitor, web], 3001)], [rule("to", [pool, db], 5432)]),
        "dashboard": ([rule("from", [gateway], 3000)], [rule("to", [api], 3001)]),
        "worker": ([rule("from", [monitor], 3002)], [rule("to", [pool], 5432)]),
        "migration": ([], [rule("to", [db], 5432)]),
        "pgbouncer": ([rule("from", [api, worker], 5432)], [rule("to", [db], 5432)]),
        "postgres": ([rule("from", [api, job, pool], 5432)], []),
    }
    for name, (incoming, outgoing) in flows.items():
        yield {"apiVersion": "networking.k8s.io/v1", "kind": "NetworkPolicy",
               "metadata": {"name": name + "-restricted"},
               "spec": {"podSelector": selector("nst-" + name),
                        "policyTypes": ["Ingress", "Egress"], "ingress": incoming,
                        "egress": outgoing + ([dns_rule] if outgoing else [])}}


def render(values):
    validate_inputs(values)
    images = values["images"]
    origin, = check.ORIGINS["staging"]
    host = origin.removeprefix("https://")
    docs = list(yaml.safe_load_all((STAGE / "prerequisites.yaml").read_text()))
    docs.extend(policies(values))
    config = yaml.safe_load((BASE / "configmap.yaml").read_text())
    config["data"].update(WEB_APP_URL=origin, ALLOWED_ORIGINS=origin, OPEN_GOOGLE_SIGNIN="false",
                          PAYMENTS_MODE="off", EMAIL_MODE="noop", ALLOWED_EMAIL_DOMAINS=values["testEmailDomains"],
                          JWT_ISSUER=values["issuer"], JWT_AUDIENCE=values["audience"],
                          DB_QUERY_EXEC_MODE="exec")
    docs.append(config)
    for role in ("api", "worker"):
        resources = list(yaml.safe_load_all((BASE / f"go-{role}-deployment.yaml").read_text()))
        deployment = next(r for r in resources if r["kind"] == "Deployment")
        container, = deployment["spec"]["template"]["spec"]["containers"]
        container["image"] = f"ghcr.io/nst-sdc/nst-go-{role}@{images[role]}"
        docs.extend(resources)

    dashboard = subprocess.check_output([sys.executable, "-B", ROOT / "scripts/render-tekron-staging-dashboard.py",
                                         "--dashboard", images["dashboard"], "--busybox", BUSYBOX],
                                        env={"PATH": os.defpath})
    web, service = yaml.safe_load_all(dashboard)
    pod = web["spec"]["template"]["spec"]
    pod.pop("affinity", None)  # The generic dashboard template selects existing cluster hosts.
    pod["initContainers"][0]["securityContext"] = {
        "allowPrivilegeEscalation": False, "capabilities": {"drop": ["ALL"]}}
    docs.extend([web, service])

    job = yaml.safe_load((BASE / "migration-job.yaml").read_text())
    job["metadata"]["name"] = "nst-db-migrate-" + images["migrate"][7:23]
    job["spec"]["suspend"] = True
    job["spec"]["template"]["spec"]["containers"][0]["image"] = (
        "ghcr.io/nst-sdc/nst-migrate@" + images["migrate"])
    docs.append(job)
    # Intentionally unbound. The staging platform owner must approve the
    # external operator and constrain Job updates to suspension changes.
    docs.append({"apiVersion": "rbac.authorization.k8s.io/v1", "kind": "Role",
                 "metadata": {"name": "staging-migration-coordinator"},
                 "rules": [
                     {"apiGroups": ["coordination.k8s.io"], "resources": ["leases"],
                      "resourceNames": ["nst-migration-lock"], "verbs": ["get", "patch"]},
                     {"apiGroups": ["batch"], "resources": ["jobs"],
                      "resourceNames": [job["metadata"]["name"]], "verbs": ["get", "patch"]},
                 ]})

    paths = [{"path": path, "pathType": "Exact", "backend": {"service": {
        "name": "nst-" + component + "-service", "port": {"number": 80}}}}
        for path, component in (("/ready", "api"), ("/api/health", "dashboard"))]
    docs.append({"apiVersion": "networking.k8s.io/v1", "kind": "Ingress",
                 "metadata": {"name": "nst-events-ingress"},
                 "spec": {"ingressClassName": values["privateIngressClass"],
                          "tls": [{"hosts": [host], "secretName": values["tlsSecret"]}],
                          "rules": [{"host": host, "http": {"paths": paths}}]}})
    for obj in docs:
        if obj["kind"] == "Namespace":
            if obj["metadata"]["name"] != NS:
                raise ValueError("unexpected namespace")
        else:
            obj["metadata"]["namespace"] = NS
        if obj["kind"] == "Deployment":
            obj["spec"]["paused"] = True
        if obj["kind"] in ("Deployment", "Job"):
            spec = obj["spec"]["template"]["spec"]
            spec["nodeSelector"] = {"kubernetes.io/os": "linux", "kubernetes.io/arch": "amd64"}
            spec["automountServiceAccountToken"] = False
            spec["enableServiceLinks"] = False
    return docs


def validate_settings(docs, settings, binaries):
    # The existing release check expects namespace-scoped objects only.
    namespace, = [item for item in docs if item["kind"] == "Namespace"]
    if namespace["metadata"]["name"] != NS:
        raise ValueError("incorrect namespace")
    scoped = [item for item in docs if item["kind"] != "Namespace"]
    missing, invalid = check.inspect("staging", scoped, settings, binaries)
    if any(settings.get(key) for key in (
            "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET",
            "PAYMENT_WEBHOOK_SECRET", "AWS_SES_FROM_EMAIL", "AWS_ACCESS_KEY_ID",
            "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN")):
        invalid.add("unexpected provider configuration")
    contract = yaml.safe_load((STAGE / "projections.example.yaml").read_text())
    dashboard = next(item for item in docs if item["metadata"]["name"] == "nst-dashboard"
                     and item["kind"] == "Deployment")
    container, = dashboard["spec"]["template"]["spec"]["containers"]
    for entry in container["env"]:
        key = entry["name"]
        if not settings.get(key):
            missing.add(key)
        elif settings[key] != entry["value"]:
            invalid.add(key)
    for key in contract["mobileBuild"]:
        if not settings.get(key, "").strip():
            missing.add(key)
    return missing, invalid


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    args = parser.add_mutually_exclusive_group(required=True)
    args.add_argument("--context", type=Path, help="create a new local tar file")
    args.add_argument("--render", type=Path, help="public inputs only, never credentials")
    parser.add_argument("--binaries", type=Path,
                        help="also check the protected staging settings and extracted binaries")
    opts = parser.parse_args()
    if opts.binaries and not opts.render:
        parser.error("--binaries requires --render")
    try:
        if opts.context:
            pack(opts.context)
            print("Verified frozen context", CONTEXT)
        else:
            docs = render(yaml.safe_load(opts.render.read_text()))
            if opts.binaries:
                missing, invalid = validate_settings(docs, os.environ, opts.binaries)
                if missing or invalid:
                    sys.exit(f"Blocked: {len(missing)} missing and {len(invalid)} invalid settings")
            yaml.safe_dump_all(docs, sys.stdout, sort_keys=False)
    except (AttributeError, KeyError, TypeError, ValueError, OSError, yaml.YAMLError,
            subprocess.SubprocessError, argparse.ArgumentTypeError):
        parser.error("invalid staging inputs, template or build inventory")


if __name__ == "__main__":
    main()
