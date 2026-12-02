#!/usr/bin/env python3
"""Generate the FANS-1/A CPDLC UPER schema (JSON) from libacars' asn1c output.

Usage (libacars 88402846 was used):
  python3 scripts/gen_fans_cpdlc_schema.py <libacars>/libacars/asn1 \
    <libacars>/libacars/asn1-format-cpdlc-text.c --ts > lib/utils/fans_cpdlc_schema.ts
  npx prettier --write lib/utils/fans_cpdlc_schema.ts
Without --ts it prints the same schema as compact JSON (used by xng and
microservice-event-digger).

libacars is MIT licensed (c) Tomasz Lemiech. The schema lists every FANS type
with the facts an unaligned-PER decoder needs: SEQUENCE members (optional or
not), CHOICE alternatives, INTEGER/ENUMERATED ranges, string sizes and
alphabets, SEQUENCE OF sizes.
"""
import json
import os
import re
import sys

asn_dir = sys.argv[1]
fmt_file = sys.argv[2]

BASES = {
    'NativeInteger': 'int', 'NativeEnumerated': 'enum', 'IA5String': 'ia5',
    'NumericString': 'numeric', 'NULL': 'null', 'BOOLEAN': 'bool',
}

types = {}

CONSTR_RE = re.compile(
    r'asn_per_constraints_t\s+(\w+)\s*(?:GCC_NOTUSED)?\s*=\s*\{\s*'
    r'\{\s*(APC_\w+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\s*\}[^,]*,\s*'
    r'\{\s*(APC_\w+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\s*\}', re.S)
MEMBER_RE = re.compile(
    r'\{\s*(ATF_\w+),\s*(\d+),\s*(?:offsetof\([^)]*\)|0),\s*([^,]+),\s*([^,]+),\s*'
    r'&asn_DEF_(\w+),\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*"([^"]*)"\s*\}', re.S)


def strip_comments(s):
    return re.sub(r'/\*.*?\*/', '', s, flags=re.S)


def parse_constr(m):
    def c(kind, bits, eff, lb, ub):
        return {'kind': kind, 'bits': int(bits), 'lb': int(lb), 'ub': int(ub)}
    return {'value': c(*m.group(2, 3, 4, 5, 6)), 'size': c(*m.group(7, 8, 9, 10, 11))}


for fn in sorted(os.listdir(asn_dir)):
    if not (fn.startswith('FANS') and fn.endswith('.c')):
        continue
    raw = open(os.path.join(asn_dir, fn)).read()
    src = strip_comments(raw)
    fbase = fn[:-2]
    constrs = {m.group(1): parse_constr(m) for m in CONSTR_RE.finditer(src)}
    v2c = None
    m = re.search(r'permitted_alphabet_code2value_\d+\[\d*\]\s*=\s*\{([^}]*)\}', src)
    if m:
        v2c = [int(x) for x in re.findall(r'\d+', m.group(1))]
    # Members arrays
    members = {}
    for m in re.finditer(r'asn_TYPE_member_t\s+(\w+)\[\]\s*=\s*\{(.*?)\n\};', src, re.S):
        mlist = []
        for mm in MEMBER_RE.finditer(m.group(2)):
            per = mm.group(8).strip()
            mlist.append({
                'name': mm.group(9), 'type': mm.group(5),
                'constr': per[1:] if per.startswith('&') else None,
            })
        members[m.group(1)] = mlist
    oms = {}
    for m in re.finditer(r'(asn_MAP_\w+_oms_\d+)\[\]\s*=\s*\{([^}]*)\}', src):
        oms[m.group(1)] = [int(x) for x in re.findall(r'\d+', m.group(2))]
    enums = {}
    for m in re.finditer(r'(asn_MAP_\w+_value2enum_\d+)\[\]\s*=\s*\{(.*?)\n\};', src, re.S):
        enums[m.group(1)] = [(int(a), s) for a, s in re.findall(r'\{\s*(\d+),\s*\d+,\s*"([^"]+)"\s*\}', m.group(2))]
    specs = {}
    for m in re.finditer(r'(asn_SPC_\w+)\s*=\s*\{(.*?)\n\};', src, re.S):
        specs[m.group(1)] = m.group(2)
    inherit = {}
    for m in re.finditer(r'(\w+)_inherit_TYPE_descriptor\(asn_TYPE_descriptor_t \*td\) \{\s*td->free_struct\s*=\s*asn_DEF_(\w+)\.free_struct', src):
        inherit[m.group(1)] = m.group(2)

    for m in re.finditer(r'(static\s+)?asn_TYPE_descriptor_t\s+asn_DEF_(\w+)\s*=\s*\{(.*?)\n\};', src, re.S):
        static, name, body = m.group(1), m.group(2), m.group(3)
        fields = [f.strip() for f in body.split(',')]
        free = fields[2]
        kindbase = None
        if free.endswith('_free'):
            fb = free[:-5]
            if fb in ('SEQUENCE', 'CHOICE', 'SEQUENCE_OF'):
                kindbase = fb
            elif fb in BASES:
                kindbase = fb
            else:
                # derived: look for <fb>_<n>_inherit
                for k, v in inherit.items():
                    if re.fullmatch(re.escape(fb) + r'_\d+', k) or k == fb:
                        kindbase = 'ref:' + v
        per = re.search(r'&(asn_PER_type_\w+)', body)
        mbr = re.search(r'(asn_MBR_\w+)', body)
        spc = re.search(r'&(asn_SPC_\w+)', body)
        t = {'file': fbase}
        if per:
            t['constr'] = constrs[per.group(1)]
        if kindbase in ('SEQUENCE', 'CHOICE', 'SEQUENCE_OF'):
            t['kind'] = {'SEQUENCE': 'seq', 'CHOICE': 'choice', 'SEQUENCE_OF': 'seqof'}[kindbase]
            t['members'] = members[mbr.group(1)]
            if kindbase == 'SEQUENCE':
                sp = specs[spc.group(1)]
                om = re.search(r'(asn_MAP_\w+_oms_\d+)', sp)
                t['optional'] = oms[om.group(1)] if om else []
        elif kindbase and kindbase.startswith('ref:'):
            base = kindbase[4:]
            if base in BASES:
                t['kind'] = BASES[base]
            else:
                t['kind'] = 'alias'
                t['of'] = base
        elif kindbase in BASES:
            t['kind'] = BASES[kindbase]
        else:
            raise SystemExit(f'unknown kind for {name} in {fn}: {free}')
        if t.get('kind') == 'enum' or (t.get('kind') == 'alias'):
            sp = specs.get(spc.group(1)) if spc else None
            if sp:
                em = re.search(r'(asn_MAP_\w+_value2enum_\d+)', sp)
                if em:
                    t['kind'] = 'enum'
                    t.pop('of', None)
                    t['values'] = [s for _, s in sorted(enums[em.group(1)])]
        if v2c and t.get('kind') == 'numeric':
            t['alphabet'] = ''.join(chr(c) for c in v2c)
        # member-level constraints
        for mb in t.get('members', []):
            if mb['constr']:
                mb['constr'] = constrs[mb['constr']]
            else:
                del mb['constr']
        key = name if not static else name  # static nested names are unique enough below
        if key in types and types[key] != t:
            raise SystemExit(f'duplicate type {key}')
        types[key] = t

# Resolve aliases whose target is a FANS type without values; keep 'alias'.
# Nested static types referenced by members are keyed by their asn_DEF name.

# Message element labels from the text formatter, keyed by CHOICE alternative.
fmt = open(fmt_file).read()
labels = {}
for which in ('Uplink', 'Downlink'):
    m = re.search(r'FANSATC%sMsgElementId_labels\[\]\s*=\s*\{(.*?)\n\};' % which, fmt, re.S)
    for alt, lab in re.findall(r'_PR_(\w+),\s*"((?:[^"\\]|\\.)*)"', m.group(1)):
        labels[alt] = lab

# Per-type text formatting (label, unit, scale) from the same file.
units = {}
for fn_, unit, mult, dec in re.findall(r'LA_ASN1_FORMATTER_FUNC\((la_asn1_format_\w+)\)\s*\{\s*la_format_INTEGER_with_unit_as_text\(p,\s*"([^"]*)",\s*([0-9.]+),\s*(\d+)\)', fmt):
    units[fn_] = {'unit': unit, 'scale': float(mult), 'decimals': int(dec)}
fmts = {}
for tname, fn_, lab in re.findall(r'\.type = &asn_DEF_(\w+), \.format = (\w+|NULL), \.label = (NULL|"[^"]*")', fmt):
    f = {}
    if lab != 'NULL':
        f['label'] = lab[1:-1]
    if fn_ in units:
        f.update(units[fn_])
    elif fn_.endswith('ENUM_as_text'):
        f['as'] = 'enum'
    elif fn_.endswith('any_as_text'):
        f['as'] = 'any'
    else:
        m = re.match(r'la_asn1_format_(FANS\w+)_as_text', fn_)
        if m:
            f['as'] = m.group(1)
    fmts[tname] = f
for tname, f in fmts.items():
    if tname in types:
        types[tname]['fmt'] = f

types['NULL'] = {'kind': 'null'}


def compact(types):
    """Smaller form shipped with the decoders (see the decoders' readers)."""
    out = {}
    for name, t in types.items():
        k = t['kind']
        c = t.get('constr')
        v = c['value'] if c else None
        sz = c['size'] if c else None
        if k == 'int':
            e = {'k': 'int', 'lb': v['lb'], 'bits': v['bits']}
            # The spare codes above the range are not legal values.
            if v['lb'] + (1 << v['bits']) - 1 > v['ub']:
                e['ub'] = v['ub']
        elif k == 'bool':
            e = {'k': 'bool'}
        elif k == 'null':
            e = {'k': 'null'}
        elif k == 'enum':
            e = {'k': 'enum', 'bits': v['bits'], 'values': t['values']}
        elif k in ('ia5', 'numeric'):
            e = {'k': 'str', 'lb': sz['lb'], 'lenBits': sz['bits'], 'charBits': v['bits']}
            if sz['lb'] + (1 << sz['bits']) - 1 > sz['ub']:
                e['ub'] = sz['ub']
            if sz['kind'] != 'APC_CONSTRAINED':
                raise SystemExit(f'unconstrained string {name}')
            if 'alphabet' in t:
                e['alphabet'] = t['alphabet']
        elif k == 'seq':
            e = {'k': 'seq', 'm': [[m['name'], m['type']] + ([1] if i in t['optional'] else [])
                                   for i, m in enumerate(t['members'])]}
        elif k == 'choice':
            e = {'k': 'choice', 'bits': v['bits'], 'm': [[m['name'], m['type']] for m in t['members']]}
        elif k == 'seqof':
            if sz['kind'] != 'APC_CONSTRAINED':
                raise SystemExit(f'unconstrained seqof {name}')
            e = {'k': 'seqof', 'lb': sz['lb'], 'lenBits': sz['bits'], 'of': t['members'][0]['type']}
            if sz['lb'] + (1 << sz['bits']) - 1 > sz['ub']:
                e['ub'] = sz['ub']
        elif k == 'alias':
            e = {'k': 'alias', 'of': t['of']}
        else:
            raise SystemExit(k)
        if c and k in ('int', 'enum') and v['kind'] != 'APC_CONSTRAINED':
            raise SystemExit(f'unconstrained {name}')
        if 'fmt' in t:
            e['fmt'] = t['fmt']
        out[name] = e
    return out


out = {
    'source': 'Generated by gen_fans_cpdlc_schema.py from libacars (MIT, (c) 2018-2023 Tomasz Lemiech): asn1c output of fans-cpdlc.asn1 and asn1-format-cpdlc-text.c',
    'labels': labels,
    'types': compact(dict(sorted(types.items()))),
}
if len(sys.argv) > 3 and sys.argv[3] == '--ts':
    print('// Generated by scripts/gen_fans_cpdlc_schema.py: do not edit.')
    print('// ' + out['source'] + '.')
    print("import type { FansSchema } from './fans_cpdlc';")
    print()
    print('export const FANS_CPDLC_SCHEMA: FansSchema = ' + json.dumps(out, indent=1) + ';')
else:
    json.dump(out, sys.stdout, separators=(',', ':'))
