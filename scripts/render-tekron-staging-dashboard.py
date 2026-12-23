"""Render the standalone dashboard for staging only. No cluster access."""
import argparse
import re
import sys

import yaml

from tekron_preflight import ORIGINS, ROOT


def digest(value):
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", value) or not value[7:].strip("0"):
        raise argparse.ArgumentTypeError("expected a nonzero SHA-256 image digest")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dashboard", required=True, type=digest)
    parser.add_argument("--busybox", required=True, type=digest)
    args = parser.parse_args()
    path = ROOT / "infrastructure/kubernetes/dashboard-deployment.yaml"
    deployment, service = yaml.safe_load_all(path.read_text())
    namespace = "nst-events-staging"
    for obj, kind, name in [(deployment, "Deployment", "nst-dashboard"),
                            (service, "Service", "nst-dashboard-service")]:
        if obj["kind"] != kind or obj["metadata"]["name"] != name:
            parser.error("unexpected dashboard resource")
        obj["metadata"]["namespace"] = namespace

    pod = deployment["spec"]["template"]["spec"]
    init, = pod["initContainers"]
    app, = pod["containers"]
    if (init["name"] != "wait-for-api" or app["name"] != "dashboard"
            or [item["name"] for item in app["env"]] != ["INTERNAL_API_URL"]):
        parser.error("review changed dashboard template before rendering")
    init["image"] = "busybox@" + args.busybox
    app["image"] = "ghcr.io/nst-sdc/nst-dashboard@" + args.dashboard
    origin, = ORIGINS["staging"]
    app["env"] = [
        {"name": "API_INTERNAL_URL", "value": f"http://nst-api-service.{namespace}.svc.cluster.local"},
        {"name": "NEXT_PUBLIC_API_URL", "value": origin},
        {"name": "NEXT_PUBLIC_APP_URL", "value": origin},
    ]
    yaml.safe_dump_all([deployment, service], sys.stdout, sort_keys=False)


if __name__ == "__main__":
    main()
