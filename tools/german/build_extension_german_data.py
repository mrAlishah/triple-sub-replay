"""Extracts the German tagger model and copies the German word lists into browser-extension/data/learner-data/.

The same inputs as the Android app's build (app/build.gradle.kts, learnerData): the model comes from the jar
org.apache.opennlp:opennlp-models-pos-de:1.3.0 (SHA-1 0b00020bbccb20a14c67c3fb20326dc0ca2c6808, Apache License 2.0), the
word lists from app/src/main/learner-data (made by tools/german/build_german_data.py, CC BY-SA 4.0), copied unchanged.

    python3 -I tools/german/build_extension_german_data.py opennlp-models-pos-de-1.3.0.jar app/src/main/learner-data browser-extension/data/learner-data
"""

import hashlib
import io
import shutil
import sys
import zipfile

MODEL_JAR_SHA1 = "0b00020bbccb20a14c67c3fb20326dc0ca2c6808"
MODEL_ENTRY = "opennlp-de-ud-gsd-pos-1.3-2.5.4.bin"
LISTS = ("de-words.txt", "de-verbs.txt")


def main(model_jar, lists, out):
    data = open(model_jar, "rb").read()
    if hashlib.sha1(data).hexdigest() != MODEL_JAR_SHA1:
        sys.exit(f"{model_jar}: unexpected SHA-1")
    package = zipfile.ZipFile(io.BytesIO(zipfile.ZipFile(io.BytesIO(data)).read(MODEL_ENTRY)))
    with open(f"{out}/de-pos.model", "wb") as f:
        f.write(package.read("pos.model"))
    for name in LISTS:
        shutil.copyfile(f"{lists}/{name}", f"{out}/{name}")
    print("de-pos.model and", ", ".join(LISTS))


if __name__ == "__main__":
    main(*sys.argv[1:4])
