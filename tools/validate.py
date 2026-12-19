"""Prüft ZUGFeRD-XML gegen XSD + Schematron (offizielle Dateien aus dem Mustang-Projekt).

  git clone --depth 1 --filter=blob:none --sparse https://github.com/ZUGFeRD/mustangproject.git mp
  cd mp && git sparse-checkout set --no-cone '*.xsd' '/validator/src/main/resources/xslt/**'
  pip install lxml saxonche
  python tools/validate.py <pfad-zu-mp> tools/out/*.xml
"""
import sys, glob, os
from lxml import etree
from saxonche import PySaxonProcessor

mp = sys.argv[1]; files = [f for a in sys.argv[2:] for f in glob.glob(a)]
R = os.path.join(mp, 'validator/src/main/resources')
XSD = {'en16931': 'schema/ZF_260/EN16931/Factur-X_EN16931.xsd', 'extended': 'schema/ZF_260/EXTENDED/Factur-X_EXTENDED.xsd'}
SCH = {'en16931': ['xslt/ZF_260/FACTUR-X_EN16931.xslt', 'xslt/en16931schematron/EN16931-CII-validation.xslt'],
       'extended': ['xslt/ZF_260/FACTUR-X_EXTENDED.xslt']}
schemas = {k: etree.XMLSchema(etree.parse(os.path.join(R, v))) for k, v in XSD.items()}
ok = True
with PySaxonProcessor(license=False) as proc:
    xp = proc.new_xslt30_processor()
    ex = {p: [xp.compile_stylesheet(stylesheet_file=os.path.join(R, s)) for s in l] for p, l in SCH.items()}
    for f in files:
        prof = 'extended' if 'extended' in f else 'en16931'
        doc = etree.parse(f); errs = []
        if not schemas[prof].validate(doc): errs += ['XSD: ' + str(e.message) for e in schemas[prof].error_log]
        node = proc.parse_xml(xml_file_name=os.path.abspath(f))
        for e in ex[prof]:
            svrl = etree.fromstring(e.transform_to_string(xdm_node=node).encode())
            for fa in svrl.iter('{http://purl.oclc.org/dsdl/svrl}failed-assert'):
                if fa.get('flag', 'fatal') in ('fatal', 'error') or fa.get('role', '').lower() in ('fatal', 'error'):
                    errs.append(f"SCH {fa.get('id')}: " + ''.join(fa.itertext()).strip()[:200])
        print(('OK   ' if not errs else 'FEHL ') + os.path.basename(f)); [print('   ', x) for x in errs]
        ok &= not errs
sys.exit(0 if ok else 1)
