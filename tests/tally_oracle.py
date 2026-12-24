"""Bağımsız aritmetik çapraz kontrolü. İmzaları ve ispatları verify.mjs denetler."""

import argparse
import json
import sys
from pathlib import Path


def totals(package, group):
    records = package["records"]
    ballots = [json.loads(r["args"][3]) for r in records if r["type"] == "Cast"]
    shares = [(r["args"][0], r["args"][1]) for r in records if r["type"] == "Share"]
    closures = [r["args"][0] for r in records if r["type"] == "Closed"]
    published = [json.loads(r["args"][0]) for r in records if r["type"] == "Result"]
    if closures != [len(ballots)] or len(published) != 1:
        raise ValueError("Kapanış sayısı veya sonuç kaydı eşleşmedi.")
    if sorted(seat for seat, _ in shares) != [0, 1, 2]:
        raise ValueError("Üç ayrı aday katkısı gerekli.")

    modulus, generator = int(group["p"]), int(group["g"])
    products = [1, 1, 1]
    for ballot in ballots:
        choices = ballot["answers"][0]["choices"]
        if len(choices) != 3:
            raise ValueError("Üç şifreli sütun gerekli.")
        for i, choice in enumerate(choices):
            products[i] = products[i] * int(choice["beta"]) % modulus
    # Her sütunun beta çarpımını üç adayın kamuya açık çözme çarpanlarına böl.
    for _, encoded in shares:
        contribution = json.loads(encoded)
        if len(contribution) != 3:
            raise ValueError("Aday katkısında üç sütun gerekli.")
        for i, item in enumerate(contribution):
            inverse = pow(int(item["factor"]), -1, modulus)
            products[i] = products[i] * inverse % modulus
    powers = {pow(generator, n, modulus): n for n in range(len(ballots) + 1)}
    counts = [powers[element] for element in products]
    if sum(counts) != len(ballots) or counts != published[0]:
        raise ValueError("Aritmetik toplam yayımlanan sonuçla uyuşmuyor.")
    return counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("--expect", nargs=3, type=int)
    options = parser.parse_args()
    group_file = Path(__file__).resolve().parents[1] / "src" / "group.json"
    try:
        counts = totals(json.loads(options.package.read_text(encoding="utf-8-sig")),
                        json.loads(group_file.read_text(encoding="utf-8")))
        if options.expect is not None and counts != options.expect:
            raise ValueError("Beklenen dağılım eşleşmedi.")
        print("PASS", counts)
    except (KeyError, ValueError, IndexError, TypeError, OSError) as error:
        print("Kontrol başarısız.", str(error), file=sys.stderr)
        sys.exit(2)
