"""Build the bundled Canon and Epson driver using Python 3.11+ and Zig 0.13.0."""
from pathlib import Path
import subprocess, re, os, tarfile, tempfile, hashlib, json

here = Path(__file__).resolve().parent
archive = next(here.glob('gutenprint*.orig.tar.xz'))
assert hashlib.sha256(archive.read_bytes()).hexdigest() == 'fb462bffd3f90b44a409e3bf57c3faa5c8428b7676ee7b8420b6b56a89f91bf6'
config = """
#define VERSION "5.3.6"
#define RELEASE_DATE "2026-02-01"
#define PACKAGE "gutenprint"
#define PACKAGE_VERSION VERSION
#define GUTENPRINT_BASE_VERSION "5.3"
#define GUTENPRINT_RELEASE_VERSION VERSION
#define PKGXMLDATADIR "."
#define HAVE_STDARG_H 1
#define HAVE_STDINT_H 1
#define HAVE_INTTYPES_H 1
#define HAVE_UNISTD_H 1
#define HAVE_SYS_TYPES_H 1
#define HAVE_STRING_H 1
#define HAVE_STRINGS_H 1
#define HAVE_STRDUP 1
#define HAVE_STRCASECMP 1
#define HAVE_VSNPRINTF 1
#define HAVE_SNPRINTF 1
#define HAVE_ASPRINTF 1
#define HAVE_VASPRINTF 1
#define HAVE_LOCALE_H 1
#define HAVE_SYS_STAT_H 1
#define HAVE_LIMITS_H 1
#define HAVE_POW 1
#define HAVE_LONG_LONG 1
#define HAVE_FLOOR 1
#define _D_ALLOC_NAMLEN(d) (strlen((d)->d_name)+1)
#define HAVE_LRINT 1
#define MAXPATHLEN 4096
const char *paperlane_xml(const char *);
"""
# The browser worker has no filesystem. Link immutable profiles and matrices.
def embed(root):
    files = set()
    def add(file):
        if file in files: return
        files.add(file)
        for ref in re.findall(r'(?:base|src)="([^"]+\.xml)"',file.read_text('utf-8')):
            add(root / ref)
    for sub in ('dither','papers'):
        for file in (root/sub).glob('*.xml'): add(file)
    for family in ('canon','escp2'):
        add(root/'printers'/f'{family}.xml')
    for n in (80,99,122,129):
        add(root/'escp2'/'model'/f'model_{n}.xml')
    with open('profiles.c','w',encoding='utf8') as out:
        out.write('#include <string.h>\nconst char *paperlane_xml(const char *p){\n')
        out.write('if(!strncmp(p,"./",2)) p+=2;\n')
        for file in sorted(files):
            name=file.relative_to(root).as_posix()
            data=file.read_text('utf8')
            if name.startswith('printers/'):
                data=re.sub(r'^\s*<printer\s[^>]*driver="(?!bjc-(?:MG|G|E|iP|TS)\d+-series"|escp2-l\d+")[^\n]*$', '',data,flags=re.M)
            out.write(f'if(!strcmp(p,"{name}"))return\n')
            for line in data.splitlines(keepends=True):
                out.write(json.dumps(line,ensure_ascii=False)+'\n')
            out.write(';\n')
        out.write('return NULL;}\n')

def build():
    with tarfile.open(archive) as src:
        src.extractall(filter='data',members=[m for m in src if re.search(r'/(include/gutenprint|src/(main|xml))/',m.name)])
    root=next(Path().glob('gutenprint-*')).rename('gp')
    main=root/'src/main'
    inc=root/'include'
    Path('config.h').write_text(config)
    version=inc/'gutenprint/gutenprint-version.h'
    text=version.with_suffix('.h.in').read_text()
    for key,value in zip(('MAJOR_VERSION','MINOR_VERSION','MICRO_VERSION','CURRENT_INTERFACE','BINARY_AGE','INTERFACE_AGE'),(5,3,6,15,6,0)):
        text=text.replace('@GUTENPRINT_'+key+'@',str(value))
    version.write_text(text)
    def edit(name,pattern,replacement):
        file=main/name
        data=file.read_text('utf8')
        changed=re.sub(pattern,replacement,data)
        assert changed!=data
        file.write_text(changed,encoding='utf8')
    edit('module.c',r'&print_(ps|pcl|dpl|lexmark|dyesub|raw)_LTX_stp_module_data,','')
    edit('path.c',r'!stat\(filename, &modstat\) && S_ISREG\(modstat.st_mode\)','paperlane_xml(filename)')
    edit('mxml-file.c',r'FILE \*fp = fopen\(file, "r"\);[\s\S]*?return doc;',
         'const char *s=paperlane_xml(file); return s?stp_mxmlLoadString(top,s,cb):NULL;')
    embed(root/'src/xml')
    files=[str(f) for f in sorted(main.glob('*.c')) if f.stem not in {
        'print-dpl','print-dyesub','print-lexmark','print-pcl','print-ps','print-raw','xmlppd'}]
    cmd=[os.environ.get('ZIG','zig'),'cc','-target','wasm32-wasi','-mexec-model=reactor',
         '-O2','-DNDEBUG','-DHAVE_CONFIG_H','-D_GNU_SOURCE','-I.',f'-I{inc}',f'-I{main}','-Wl,--strip-all',
         '-Wl,-z,stack-size=1048576','-Wl,--import-memory','-Wl,--export=malloc',
         '-Wl,--export=render','-Wl,--export=output','-o',str(here.parent/'docs/inkjet.wasm'),
         str(here/'render.c'),'profiles.c',*files]
    subprocess.run(cmd,check=True)

with tempfile.TemporaryDirectory(dir=os.getenv('BUILD_TEMP')) as tmp:
    prev=Path.cwd()
    try:
        os.chdir(tmp)
        build()
    finally:
        os.chdir(prev)
