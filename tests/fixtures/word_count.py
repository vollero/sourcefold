"""Count words in a UTF-8 text file."""

from collections import Counter
from pathlib import Path
import re
import sys


def count_words(path: Path) -> Counter[str]:
    """Return word frequencies, ignoring capitalization."""
    text = path.read_text(encoding="utf-8")
    words = re.findall(r"[^\W\d_]+", text.casefold())
    return Counter(words)


if __name__ == "__main__":
    counts = count_words(Path(sys.argv[1]))
    for word, frequency in counts.most_common(10):
        print(f"{word:<20} {frequency:>4}")
