"""Fork-owned. The TripleSub Chrome extension zip and the workflow that publishes it."""
import hashlib
import json
import re
import shutil
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build_chrome_extension_zip as builder

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = ROOT / ".github/workflows/triplesub-extension.yml"
UPSTREAM_WORKFLOW = ROOT / ".github/workflows/browser-extension.yml"
FOLDER = builder.FOLDER


def code(path):
    return "\n".join(line for line in path.read_text(encoding="utf-8").splitlines() if not line.lstrip().startswith("#"))


def run_blocks(text):
    blocks, lines, i = [], text.splitlines(), 0
    while i < len(lines):
        match = re.match(r"^(\s*)run:\s*\|\s*$", lines[i])
        i += 1
        if not match:
            continue
        indent, block = len(match.group(1)), []
        while i < len(lines) and (not lines[i].strip() or len(lines[i]) - len(lines[i].lstrip()) > indent):
            block.append(lines[i])
            i += 1
        blocks.append("\n".join(block))
    return blocks


def job(text, name):
    jobs = "\n" + text.split("\njobs:\n", 1)[1]
    return re.split(r"(?m)^  [A-Za-z0-9_-]+:\s*$", jobs.split(f"\n  {name}:\n", 1)[1])[0]


class RealZipTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = Path(tempfile.mkdtemp())
        cls.zip = cls.dir / "ext.zip"
        builder.build(cls.zip)
        cls.names = zipfile.ZipFile(cls.zip).namelist()

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dir)

    def test_the_real_zip_is_complete_and_clean(self):
        self.assertEqual([], builder.problems(self.zip))

    def test_one_folder_with_the_manifest_directly_inside(self):
        self.assertEqual({FOLDER}, {n.split("/")[0] for n in self.names})
        self.assertIn(f"{FOLDER}/manifest.json", self.names)
        manifest = json.loads(zipfile.ZipFile(self.zip).read(f"{FOLDER}/manifest.json"))
        self.assertTrue(manifest["name"].startswith("TripleSub Replay"))
        self.assertTrue(manifest["key"], "the public key that fixes the extension ID")

    def test_tests_docs_and_secrets_are_left_out_and_the_licences_are_in(self):
        inside = {n[len(FOLDER) + 1:] for n in self.names}
        self.assertFalse([n for n in inside if n.startswith(("test/", "browser-tests/"))])
        self.assertNotIn("README.md", inside)
        self.assertFalse([n for n in inside if n.lower().endswith((".pem", ".crx", ".key"))])
        for needed in ("LICENSE", "THIRD_PARTY_NOTICES.md", "fonts/OFL.txt", "data/learner-data/en-pos.model", "data/full-backup.js", "ui/full-backup.js"):
            self.assertIn(needed, inside)
        licence = zipfile.ZipFile(self.zip).read(f"{FOLDER}/LICENSE").decode()
        self.assertIn("Hoang Trung Kien", licence)

    def test_the_same_files_give_the_same_bytes(self):
        again = self.dir / "again.zip"
        builder.build(again)
        self.assertEqual(hashlib.sha256(self.zip.read_bytes()).hexdigest(), hashlib.sha256(again.read_bytes()).hexdigest())


class BrokenZipTests(unittest.TestCase):
    """A small extension in a temporary folder, broken one way at a time."""

    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir)
        self.source = self.dir / "browser-extension"
        (self.source / "ui").mkdir(parents=True)
        (self.source / "data/learner-data").mkdir(parents=True)
        (self.source / "icons").mkdir()
        manifest = {
            "name": "TripleSub Replay", "key": "AAAA", "icons": {"16": "icons/i.png"}, "background": {"service_worker": "background.js"},
            "action": {"default_popup": "ui/popup.html", "default_icon": {"16": "icons/i.png"}},
            "content_scripts": [{"js": ["data/a.js"], "css": ["ui/c.css"]}],
        }
        files = {
            "manifest.json": json.dumps(manifest), "background.js": "importScripts('data/a.js');\nlearnerFile('en-words.txt');\nchrome.runtime.getURL('icons/i.png');",
            "ui/popup.html": '<script src="../data/a.js"></script><link href="c.css" rel="stylesheet">', "ui/c.css": "a{background:url('../icons/i.png')}",
            "data/a.js": "", "icons/i.png": "x", "data/learner-data/en-words.txt": "w",
        }
        for name, text in files.items():
            (self.source / name).write_text(text)
        (self.dir / "LICENSE").write_text("MIT")
        (self.dir / "THIRD_PARTY_NOTICES.md").write_text("notices")

    def problems(self):
        out = self.dir / "x.zip"
        builder.build(out, self.source, self.dir)
        return builder.problems(out)

    def test_the_small_extension_is_clean(self):
        self.assertEqual([], self.problems())

    def test_a_file_the_manifest_names_but_is_missing(self):
        (self.source / "data/a.js").unlink()
        self.assertIn("manifest.json needs data/a.js, which is not in the zip", self.problems())

    def test_a_page_stylesheet_image_or_data_file_the_code_names_but_is_missing(self):
        (self.source / "ui/c.css").unlink()
        (self.source / "icons/i.png").unlink()
        (self.source / "data/learner-data/en-words.txt").unlink()
        text = "\n".join(self.problems())
        for path in ("ui/c.css", "icons/i.png", "data/learner-data/en-words.txt"):
            self.assertIn(f"needs {path}", text)

    def test_no_key_no_licence_and_a_leaked_test_or_secret_are_reported(self):
        manifest = json.loads((self.source / "manifest.json").read_text())
        del manifest["key"]
        (self.source / "manifest.json").write_text(json.dumps(manifest))
        (self.source / "test").mkdir()
        (self.source / "test/x.test.js").write_text("")
        (self.source / "private.pem").write_text("stand-in file, not a key")
        (self.dir / "LICENSE").unlink()
        out = self.dir / "x.zip"
        # build() reads the notices from the repo root, so a missing LICENSE stops the build; check the zip as a published file would be.
        with self.assertRaises(FileNotFoundError):
            builder.build(out, self.source, self.dir)
        (self.dir / "LICENSE").write_text("MIT")
        builder.build(out, self.source, self.dir)
        with zipfile.ZipFile(out, "a") as archive:
            archive.writestr(f"{FOLDER}/test/x.test.js", "")
            archive.writestr(f"{FOLDER}/oops.pem", "k")
        text = "\n".join(builder.problems(out))
        self.assertIn("no public key", text)
        self.assertIn("not for users: test/x.test.js", text)
        self.assertIn("not for users: oops.pem", text)

    def test_the_build_itself_leaves_tests_and_dot_files_out(self):
        (self.source / "test").mkdir()
        (self.source / "test/x.test.js").write_text("")
        (self.source / ".DS_Store").write_text("")
        out = self.dir / "x.zip"
        builder.build(out, self.source, self.dir)
        names = zipfile.ZipFile(out).namelist()
        self.assertFalse([n for n in names if "/test/" in n or n.endswith(".DS_Store")])

    def test_an_entry_outside_the_folder_is_refused(self):
        out = self.dir / "x.zip"
        builder.build(out, self.source, self.dir)
        with zipfile.ZipFile(out, "a") as archive:
            archive.writestr("elsewhere.txt", "x")
        self.assertIn("outside", builder.problems(out)[0])


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.text = code(WORKFLOW)

    def test_actions_are_pinned_by_commit(self):
        for use in re.findall(r"uses:\s*(\S+)", self.text):
            self.assertRegex(use, r"@[0-9a-f]{40}$")

    def test_it_never_runs_for_a_pull_request_target_or_other_environment(self):
        self.assertNotIn("pull_request_target", self.text)
        self.assertNotIn("environment:", self.text)

    def test_nothing_from_a_pull_request_reaches_a_shell(self):
        for block in run_blocks(self.text):
            self.assertNotIn("${{", block)

    def test_only_the_publish_job_can_write_and_only_by_hand_on_mydevelop_in_the_fork(self):
        self.assertEqual(1, self.text.count("contents: write"))
        publish = job(self.text, "publish")
        self.assertIn("contents: write", publish)
        for needed in ("github.repository == 'mrAlishah/triple-sub-replay'", "github.event_name == 'workflow_dispatch'", "github.ref == 'refs/heads/mydevelop'"):
            self.assertIn(needed, publish)
        self.assertIn("github.repository == 'mrAlishah/triple-sub-replay'", job(self.text, "build"))
        self.assertNotIn("gh release", job(self.text, "build"))

    def test_checks_run_on_prs_and_mydevelop_pushes_but_publishing_has_no_automatic_trigger(self):
        on = self.text.split("\npermissions:", 1)[0]
        self.assertIn("branches: [mydevelop]", on)
        self.assertNotIn("branches: [main]", on)
        self.assertIn("workflow_dispatch:", on)
        self.assertNotIn("schedule:", on)

    def test_the_release_is_a_pre_release_and_never_the_latest(self):
        commands = re.findall(r"gh release (create|edit)[^\n]*(?:\\\n[^\n]*)*", self.text)
        self.assertEqual(["create", "edit"], commands)
        for command in re.findall(r"gh release (?:create|edit)[^\n]*(?:\\\n[^\n]*)*", self.text):
            self.assertIn("--prerelease", command)
            self.assertIn("--latest=false", command)
        self.assertIn("tag=triplesub-extension-preview", self.text)
        self.assertIn('gh release upload "$tag" TripleSub-Chrome-extension.zip TripleSub-Chrome-extension.zip.sha256 --clobber', self.text)
        self.assertEqual(0, len(re.findall(r"gh release (?:delete|publish)", self.text)))

    def test_every_publish_rewrites_its_provenance_and_only_the_zip_and_its_checksum_leave_the_runner(self):
        publish = job(self.text, "publish")
        for needed in ("${EXT_VERSION}", "/commit/${SHA}", "${EXT_SHA256}", "sha256sum TripleSub-Chrome-extension.zip", "--notes"):
            self.assertIn(needed, publish)
        self.assertEqual(2, publish.count("--notes"), "create and edit both rewrite the notes")
        # Nothing is uploaded as a workflow artifact, and only those two files are attached to the release.
        self.assertNotIn("upload-artifact", self.text)
        self.assertNotIn("upload-release-asset", self.text)
        self.assertEqual(1, self.text.count("gh release upload"))
        self.assertNotRegex(self.text.lower(), r"\.pem|private[ _-]?key|secrets\.")

    def test_the_zip_comes_from_the_checked_builder_script(self):
        self.assertEqual(2, self.text.count("python3 tools/build_chrome_extension_zip.py TripleSub-Chrome-extension.zip"))
        self.assertEqual(FOLDER, "TripleSub-Chrome-extension")

    def test_upstreams_workflow_publishes_only_from_the_upstream_repository(self):
        upstream = code(UPSTREAM_WORKFLOW)
        self.assertIn("if: github.repository == 'hoangkien1703/dual-sub-replay' && github.ref == 'refs/heads/main' && github.event_name != 'pull_request'", upstream)
        self.assertIn("DualSub-Chrome-extension.zip", upstream)
        self.assertNotIn("TripleSub", upstream)


if __name__ == "__main__":
    unittest.main()
