#!/usr/bin/env python3
"""Check A for the complete tracked marketplace candidate tree.

Adapted from harklight-agent release-0.2.57 customer_boundary.py and
check_customer_references.py, plus harklight-server's newer reference rules.
Only the internal-reference scan applies to this source-tree payload.
"""
import argparse
import codecs
import hashlib
import ipaddress
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import urlsplit

RECORD = re.compile(r'\b(?:wi|asg|att|art|dr|s|w|proc|turn)_[0-9a-f]{8}(?:-[0-9a-f-]{27,})?\b')
def map_strings(value):
    """Keep source text and every shipped sourcemap metadata string."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for key, child in value.items():
            yield key
            yield from map_strings(child)
    elif isinstance(value, list):
        for child in value:
            yield from map_strings(child)


def private_address(value):
    try:
        address = ipaddress.ip_address(value)
        return address.is_private or address.is_loopback or (address.version == 4 and
            address in ipaddress.ip_network('100.64.' + '0.0/10'))
    except ValueError:
        return False


PRIVATE_NAMES = {
    '2c8c4f00dee0bb25cb5cda2ef243456e7fa9a11dbb37a24b159d3c35177a0393',
    '34831eccb70007e3ed06bb8ba0e2c80e661c440d09fb6513c96cd1fdeb5c57cc',
    '425f582e5c8a6b5a980f2cfe36b5f057b8052c7ba70ff2c9802c8f5ccf2178af',
    '833dc869548f1c4cf789a9fed733def2aae92697070cb31066b883ea6f91d4aa',
    '8b3d8d8d557b66d3a2524117171e1ad4cb6affb18b29f5ef2196755736d649ef',
    'b6ff9914366deb5d4d4a43d7d44c85ec462977d28600694816168ff707ade897',
    'c0d93ea09e20eb4c5ca5b8f26dead01bd67c5599fadc8ceb44ba7e24d48722fc',
    'c6c2307ac025abfed680cb646bc38ca3c3d6e02662a0f2faa143dcff22268a49',
    'c9bc5884fe86a6255d97633cb65e61d4a73f7eca69206fdfdc692d5bc6c6ec67',
    'd2f447346a412ee95872a46a3e2fa1348d08af52ff6ab3edd4dc48ed30c8660a',
    'e5f3fb38acf855bcada5710aad0bb6ef29e18a4a71e646df138d4e0fa88c66c2',
    'fe05771a3d1c86c1f2849cb099d8f5377f65e461ba999dbacf8337cdd501743e',
}

# Keep the inherited patterns readable without embedding host-specific paths.
HOST_PATH = re.compile(
    r'''(?:/(?:home|Users)/[^\s"'`<>]+|/mnt/''' +
    r'''shared-workspace[^\s"'`<>]*|~/\.tightbeam[^\s"'`<>]*)''')
ADDRESS = re.compile(
    r'(?<![\w.])(?:[0-9]{1,3}\.){3}[0-9]{1,3}(?![\w.])|'
    r'(?<![\w:])(?:[0-9a-fA-F]{1,4}:)+[0-9a-fA-F:]*:[0-9a-fA-F:.]*(?![\w:])|'
    r'(?<![\w:]):' + r':1(?![\w:])')
URL = re.compile(r'''(?:https?|ssh)://[^\s<>`"'\)\]\\,]+''')
HOST = re.compile(r'(?i)\b(?:[a-z0-9-]+\.)+(?:local|internal|lan|ts\.net)\b|\blocal' + r'host\b')


def scan(name, content):
    """Reuse the Server's address, record, host and sourcemap checks."""
    findings = []

    def finding(quote, reason):
        row = dict(file=name, quote=quote, reason=reason)
        if row not in findings:
            findings.append(row)

    if name.endswith('.map'):
        try:
            # Decode escaped source text and all metadata, including sources.
            content += '\n' + '\n'.join(map_strings(json.loads(content)))
        except (ValueError, TypeError):
            pass  # The original text is still scanned.
    for match in ADDRESS.finditer(content):
        if private_address(match.group()):
            finding(match.group(), 'Non-public address in candidate tree')
    for value in URL.findall(content):
        try:
            host = urlsplit(value).hostname or ''
        except ValueError:
            continue
        if private_address(host):
            finding(value, 'Non-public address in URL')
    for token in re.findall(r'[A-Za-z]+', content):
        if hashlib.sha256(token.lower().encode()).hexdigest() in PRIVATE_NAMES:
            finding(token, 'Internal host name in shipped text')
    for match in HOST.finditer(content):
        finding(match.group(), 'Internal hostname in candidate tree')
    for match in HOST_PATH.finditer(content):
        finding(match.group(), 'Host-specific path in candidate tree')
    for match in RECORD.finditer(content):
        finding(match.group(), 'Internal record identifier in shipped text')
    return findings


def git(*args):
    return subprocess.check_output(['git', *args])


def encoded(value):
    return (json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True) + '\n').encode()


def inventory():
    """Read every tracked blob from HEAD, including binary and hidden files."""
    files, findings = [], []
    for entry in git('ls-tree', '-rz', '--full-tree', 'HEAD').split(b'\0'):
        if not entry:
            continue
        metadata, raw_name = entry.split(b'\t', 1)
        mode, kind, oid = metadata.decode().split()
        name = raw_name.decode('utf-8', errors='surrogateescape')
        findings.extend(scan(name, name))
        if kind != 'blob':
            # Gitlinks have no payload bytes in this tree to inventory.
            files.append(dict(file=name, mode=mode, object=oid, kind=kind))
            findings.append(dict(file=name, quote=oid, reason='Tracked entry has no file bytes in candidate tree'))
            continue
        data = git('cat-file', 'blob', oid)
        row = dict(file=name, mode=mode, sha256=hashlib.sha256(data).hexdigest())
        try:
            if data.startswith((codecs.BOM_UTF32_LE, codecs.BOM_UTF32_BE)):
                encoding = 'utf-32'
            elif data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
                encoding = 'utf-16'
            else:
                encoding = 'utf-8-sig'
            content = data.decode(encoding)
            if '\0' in content:
                raise UnicodeError('NUL bytes')
        except UnicodeError:
            row.update(text=False, reason='Non-text file; inventoried by sha256')
        else:
            row['text'] = True
            findings.extend(scan(name, content))
        files.append(row)
    files.sort(key=lambda row: row['file'])
    return files, findings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--event', type=Path, required=True)
    args = parser.parse_args()
    event = json.loads(args.event.read_text())
    files, findings = inventory()
    tree = git('rev-parse', 'HEAD^{tree}').decode().strip()
    report = dict(schema=1, check='A', candidate_tree_sha=tree,
                  candidate_merge_commit=git('rev-parse', 'HEAD').decode().strip(),
                  pr_head_sha=event['pull_request']['head']['sha'],
                  base_sha=event['pull_request']['base']['sha'], pr_number=event['number'],
                  inventory=files, inventory_sha256=hashlib.sha256(encoded(files)).hexdigest(),
                  findings=findings, clean=not findings)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(encoded(report))
    print('Candidate tree SHA: ' + tree)
    print('Receipt sha256: ' + hashlib.sha256(args.output.read_bytes()).hexdigest())
    print('Check A: ' + ('clean' if report['clean'] else 'blocked'))
    return 0 if report['clean'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
