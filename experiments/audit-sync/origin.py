"""Inspect generated HTML without network access or printing URLs and scripts."""
from html.parser import HTMLParser
from pathlib import Path
import sys


class Audit(HTMLParser):
    def __init__(self):
        super().__init__()
        self.policy = False
        self.inline = self.handlers = self.external = 0

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == 'meta' and (values.get('http-equiv') or '').lower() == 'content-security-policy':
            self.policy |= bool(values.get('content'))
        if tag == 'script':
            if 'src' in values:
                self.external += 1
            elif (values.get('type') or '').lower() in ('', 'module', 'text/javascript', 'application/javascript'):
                self.inline += 1
        self.handlers += sum(k.startswith('on') for k in values)


for path in sys.argv[1:]:
    audit = Audit()
    audit.feed(Path(path).read_text(encoding='utf-8'))
    audit.close()
    print(Path(path).parent.name, dict(meta_csp=audit.policy, inline=audit.inline,
                                      script_src=audit.external, handlers=audit.handlers))
