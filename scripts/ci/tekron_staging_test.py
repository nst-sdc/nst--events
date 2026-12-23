"""Staging contracts with synthetic inputs only. No service or network clients."""
import copy
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import yaml

from scripts import tekron_staging as stage


def fixture():
    names = ("api", "worker", "dashboard", "migrate")
    return dict(images={n: "sha256:" + stage.sha(n.encode()) for n in names},
                privateIngressClass="fixture-private", gatewayNamespace="fixture-gateway",
                gatewayApp="fixture-controller", monitorNamespace="fixture-monitor",
                monitorApp="fixture-scraper", tlsSecret="fixture-certificate",
                issuer="fixture-issuer", audience="fixture-audience", testEmailDomains="staff.invalid")


class StagingTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.docs = stage.render(fixture())
        cls.by_name = {(d["kind"], d["metadata"]["name"]): d for d in cls.docs}

    def test_inputs(self):
        with self.assertRaises(ValueError):
            stage.validate_inputs(yaml.safe_load((stage.STAGE / "inputs.example.yaml").read_text()))
        for field, value in (("gatewayNamespace", "nst-events"), ("tlsSecret", ""),
                             ("images", dict(fixture()["images"], api="latest")),
                             ("images", dict(fixture()["images"], worker="sha256:" + "0"*64)),
                             ("unexpected", "unused")):
            with self.subTest(field=field), self.assertRaises(ValueError):
                stage.validate_inputs(dict(fixture(), **{field: value}))

    def test_scope_and_rbac(self):
        self.assertEqual(len(self.docs), len(self.by_name))
        self.assertEqual(stage.render(fixture()), self.docs)
        self.assertIn(("Namespace", stage.NS), self.by_name)
        for d in self.docs:
            if d["kind"] != "Namespace":
                self.assertEqual(d["metadata"]["namespace"], stage.NS)
            self.assertNotIn(d["kind"], ["Secret", "ClusterRole", "ClusterRoleBinding"])
            if d["kind"] == "Role":
                for rule in d["rules"]:
                    self.assertTrue(set(rule["resources"]) <= {"jobs", "leases", "deployments"})
                    self.assertTrue(set(rule["verbs"]) <= {"get", "list", "watch", "patch"})
                    if "patch" in rule["verbs"]:
                        self.assertEqual(len(rule["resourceNames"]), 1)
            if d["kind"] == "RoleBinding":
                self.assertEqual(d["roleRef"]["name"], "staging-observer")
                self.assertEqual(d["subjects"], [{"name": "staging-observer",
                                                 "kind": "ServiceAccount", "namespace": stage.NS}])

    def test_workloads(self):
        expected = fixture()["images"]
        found = set()
        for d in self.docs:
            if d["kind"] not in ("Job", "Deployment"):
                continue
            spec = d["spec"]["template"]["spec"]
            app, = spec["containers"]
            name = app["name"]
            found.add(name)
            self.assertTrue(app["image"].endswith("@" + expected[name]))
            self.assertFalse(spec["automountServiceAccountToken"])
            self.assertTrue(spec["securityContext"]["runAsNonRoot"])
            self.assertEqual(spec["nodeSelector"]["kubernetes.io/arch"], "amd64")
            for c in spec["containers"] + spec.get("initContainers", []):
                self.assertFalse(c["securityContext"]["allowPrivilegeEscalation"])
                self.assertIn("ALL", c["securityContext"]["capabilities"]["drop"])
            if name == "dashboard":
                self.assertEqual(spec["initContainers"][0]["image"], "busybox@" + stage.BUSYBOX)
                self.assertNotIn("affinity", spec)
                self.assertNotIn("envFrom", app)
            if name == "migrate":
                self.assertTrue(d["spec"]["suspend"])
                self.assertEqual(d["spec"]["backoffLimit"], 0)
                self.assertEqual(app["envFrom"], [{"secretRef": {"name": "nst-db-admin-secrets"}}])
                self.assertNotIn("command", app)
            else:
                self.assertTrue(d["spec"]["paused"])
                self.assertNotIn("nst-db-admin-secrets", str(spec))
                svc = self.by_name["Service", "nst-" + name + "-service"]["spec"]
                self.assertEqual(svc.get("type", "ClusterIP"), "ClusterIP")
                self.assertEqual(svc["selector"]["app"], d["spec"]["template"]["metadata"]["labels"]["app"])
        self.assertEqual(found, set(expected))

    def test_network_and_tls(self):
        ingress = self.by_name["Ingress", "nst-events-ingress"]["spec"]
        self.assertEqual(ingress["ingressClassName"], "fixture-private")
        rule, = ingress["rules"]
        self.assertEqual(ingress["tls"], [{"hosts": [rule["host"]], "secretName": "fixture-certificate"}])
        self.assertEqual([(p["path"], p["pathType"]) for p in rule["http"]["paths"]],
                         [("/ready", "Exact"), ("/api/health", "Exact")])
        policies = {name: v["spec"] for (kind, name), v in self.by_name.items() if kind == "NetworkPolicy"}
        self.assertEqual(policies.pop("default-deny"), {"podSelector": {}, "policyTypes": ["Ingress", "Egress"]})
        self.assertEqual(len(policies), 6)
        for policy in policies.values():
            for direction, peers in (("ingress", "from"), ("egress", "to")):
                for flow in policy[direction]:
                    self.assertTrue(flow[peers])
                    for dest in flow[peers]:
                        self.assertTrue(dest["podSelector"]["matchLabels"])
                        self.assertNotIn("ipBlock", dest)
                    self.assertTrue(all(p["port"] in {53, 3000, 3001, 3002, 5432} for p in flow["ports"]))
        self.assertEqual(policies["migration-restricted"]["ingress"], [])
        self.assertEqual(policies["worker-restricted"]["egress"][0]["to"], [stage.peer("nst-pgbouncer")])
        self.assertEqual(policies["dashboard-restricted"]["egress"][0]["to"], [stage.peer("nst-api")])

    def test_effective_config(self):
        docs = copy.deepcopy(self.docs)
        config = next(d["data"] for d in docs if d["kind"] == "ConfigMap")
        for key, value in {"PAYMENTS_MODE": "off", "EMAIL_MODE": "noop",
                           "OPEN_GOOGLE_SIGNIN": "false", "ALLOW_INSECURE_COOKIES_LOCAL_DEV": "false"}.items():
            self.assertEqual(config[key], value)
        origin = "https://staging.invalid"
        config.update(WEB_APP_URL=origin, ALLOWED_ORIGINS=origin)
        ingress = next(d["spec"] for d in docs if d["kind"] == "Ingress")
        ingress["rules"][0]["host"] = ingress["tls"][0]["hosts"][0] = "staging.invalid"
        web = next(d for d in docs if d["metadata"]["name"] == "nst-dashboard")
        for entry in web["spec"]["template"]["spec"]["containers"][0]["env"]:
            if entry["name"].startswith("NEXT_PUBLIC_"):
                entry["value"] = origin
        env = {key: stage.sha(("fixture-" + key).encode()) for key in
               ("JWT_SECRET", "COOKIE_SECRET", "METRICS_TOKEN", "AUTH_EVENTS_IP_PEPPER")}
        env.update(DATABASE_URL="postgresql://nst_app:fixture@pool.invalid/test?sslmode=verify-full",
                   WORKER_DATABASE_URL="postgresql://nst_worker:fixture@pool.invalid/test?sslmode=verify-full",
                   DIRECT_DATABASE_URL="postgresql://nst_app:fixture@direct.invalid/test?sslmode=verify-full",
                   GOOGLE_CLIENT_ID="fixture-web", GOOGLE_CLIENT_SECRET="fixture-oauth",
                   GOOGLE_CALLBACK_URL=origin + "/auth/google/callback", EXPO_ACCESS_TOKEN="fixture-push",
                   NEXT_PUBLIC_API_URL=origin, NEXT_PUBLIC_APP_URL=origin, EXPO_PUBLIC_API_URL=origin,
                   API_INTERNAL_URL="http://nst-api-service.nst-events-staging.svc.cluster.local",
                   EXPO_PUBLIC_WEB_APP_URL=origin, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID="fixture-web",
                   EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID="fixture-ios", EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID="fixture-android",
                   EXPO_PUBLIC_SUPPORT_EMAIL="support@staff.invalid", EXPO_PUBLIC_PRIVACY_POLICY_URL=origin+"/privacy-policy")
        with patch.dict(stage.check.ORIGINS, staging=(origin,)):
            self.check_settings(docs, env)

    def check_settings(self, docs, env):
        with tempfile.TemporaryDirectory() as private:
            bins = Path(os.environ.get("M7_BIN_DIR", private))
            if bins == Path(private):
                for name in ("api", "worker"):
                    (bins / name).write_bytes(b"synthetic")
                mocked = patch.object(stage.check, "correct_command", return_value=True)
                mocked.start()
                self.addCleanup(mocked.stop)
            self.assertEqual(stage.validate_settings(docs, env, bins), (set(), set()))
            for overrides in ({"PAYMENTS_MODE": "live"}, {"EMAIL_MODE": "ses"},
                              {"RAZORPAY_KEY_ID": "fixture"}, {"EXPO_ACCESS_TOKEN": ""},
                              {"NEXT_PUBLIC_APP_URL": "https://wrong.invalid"}):
                self.assertNotEqual(stage.validate_settings(docs, env | overrides, bins), (set(), set()))

    def test_prerequisites_and_settings_templates(self):
        contract = yaml.safe_load((stage.STAGE / "projections.example.yaml").read_text())
        self.assertEqual(set(contract["nst-worker-secrets"]), {"WORKER_DATABASE_URL", "EXPO_ACCESS_TOKEN"})
        self.assertEqual(set(contract["nst-db-admin-secrets"]), {"DATABASE_URL"})
        self.assertIn("METRICS_TOKEN", contract["nst-api-secrets"])
        for group in contract.values():
            for value in group.values():
                self.assertTrue(value.startswith("<"))
        config = self.by_name["ConfigMap", "nst-go-config"]["data"]
        self.assertFalse(set(config) & stage.check.SENSITIVE)
        self.assertNotIn("ADMIN_DATABASE_URL", config)

    def test_workflow_boundary(self):
        workflow = yaml.load((stage.ROOT / ".github/workflows/tekron-staging-validation.yml").read_text(),
                             Loader=yaml.BaseLoader)
        self.assertEqual(list(workflow["on"]), ["workflow_dispatch"])
        self.assertEqual(workflow["permissions"], {"contents": "read"})
        job, = workflow["jobs"].values()
        self.assertNotIn("environment", job)
        self.assertIn("refs/heads/tekron", job["if"])
        self.assertNotRegex(str(job), r"kubectl|--push|docker push|docker login|secrets\.|deploy-|eas update")


if __name__ == "__main__":
    unittest.main()
