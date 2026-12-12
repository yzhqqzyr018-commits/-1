#!/usr/bin/env python3
"""Build the E-Scooter Park APK from game/www + android/.

Steps
  1. stage game/www -> build/stage/assets/www
     * every models/<name>.glb becomes models/<name>-data.js  (window.GLB_MODELS[...] = base64)
     * every file under assets/ (textures, audio, fonts) is bundled into
       assets/asset-data.js (window.ASSET_DATA[url] = base64) and the raw files are dropped
       (the Android wrapper loads file:// pages, where fetch()/XHR of other files is blocked
        and file:// images would taint WebGL textures - base64 + blob: URLs avoid both)
  2. patch versionCode / versionName in the binary AndroidManifest.xml
  3. write an unsigned, 4-byte aligned zip (resources.arsc stored)
  4. sign v1+v2 with apksig and verify

usage: python3 tools/build_apk.py [--version-code 10] [--version-name 3.0] [--out dist/x.apk]
"""
import argparse, base64, os, shutil, struct, subprocess, sys, zipfile, zlib, json, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, 'game', 'www')
AND = os.path.join(ROOT, 'android')
BUILD = os.path.join(ROOT, 'build')
TOOLS = os.path.join(ROOT, 'tools')
KEYDIR = os.environ.get('ESP_KEY_DIR', os.path.join(ROOT, 'keys'))
APKSIG = os.environ.get('APKSIG_JAR', os.path.join(BUILD, 'apksig-2.3.0.jar'))
JAVA8 = os.environ.get('JAVA8', '/usr/lib/jvm/java-8-openjdk-amd64/bin/java')
APKSIG_URL = 'https://repo1.maven.org/maven2/com/android/tools/build/apksig/2.3.0/apksig-2.3.0.jar'
SKIP_DIRS = {'.qa', '__pycache__'}
SKIP_EXT = {'.md', '.map', '.blend', '.psd'}


def log(*a):
    print('[build]', *a, flush=True)


# ---------------------------------------------------------------- staging
def stage(dst):
    dst = os.path.abspath(dst)
    for protected in (ROOT, WWW, os.path.expanduser('~'), '/'):
        p = os.path.abspath(protected)
        if dst == p or p.startswith(dst + os.sep) or dst.startswith(WWW + os.sep):
            raise SystemExit('refusing to stage into %s' % dst)
    if os.path.exists(dst):
        # only ever wipe a folder this script staged before (marker file) or an empty one
        if os.listdir(dst) and not os.path.exists(os.path.join(dst, '.esp-stage')):
            raise SystemExit('%s exists and is not a stage folder; pick an empty/new folder' % dst)
        shutil.rmtree(dst)
    os.makedirs(dst)
    open(os.path.join(dst, '.esp-stage'), 'w').write('staged by tools/build_apk.py\n')
    bundled = {}
    for dirpath, dirnames, filenames in os.walk(WWW):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS and not d.startswith('.')]
        rel_dir = os.path.relpath(dirpath, WWW).replace(os.sep, '/')
        rel_dir = '' if rel_dir == '.' else rel_dir + '/'
        for fn in filenames:
            if fn.startswith('.') or os.path.splitext(fn)[1].lower() in SKIP_EXT:
                continue
            src = os.path.join(dirpath, fn)
            rel = rel_dir + fn
            if rel.startswith('models/') and fn.endswith('.glb'):
                name = fn[:-4]
                b64 = base64.b64encode(open(src, 'rb').read()).decode('ascii')
                js = ("window.GLB_MODELS=window.GLB_MODELS||{};\n"
                      "window.GLB_MODELS['models/%s.glb']='%s';\n" % (name, b64))
                out = os.path.join(dst, 'models', name + '-data.js')
                os.makedirs(os.path.dirname(out), exist_ok=True)
                open(out, 'w').write(js)
                log('bundled model', rel, '%.1f MB' % (os.path.getsize(src) / 1e6))
                continue
            if rel.startswith('assets/'):
                bundled[rel] = base64.b64encode(open(src, 'rb').read()).decode('ascii')
                continue
            out = os.path.join(dst, rel)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            shutil.copy2(src, out)
    # asset bundle (always written so the <script> tag never 404s)
    parts = ["window.ASSET_DATA=window.ASSET_DATA||{};"]
    for rel in sorted(bundled):
        parts.append("window.ASSET_DATA[%s]='%s';" % (json.dumps(rel), bundled[rel]))
    os.makedirs(os.path.join(dst, 'assets'), exist_ok=True)
    open(os.path.join(dst, 'assets', 'asset-data.js'), 'w').write('\n'.join(parts) + '\n')
    log('bundled %d binary assets into assets/asset-data.js' % len(bundled))
    # inject the generated data scripts into the staged index.html
    idx = os.path.join(dst, 'index.html')
    html = open(idx, encoding='utf-8').read()
    models = sorted(f for f in os.listdir(os.path.join(dst, 'models')) if f.endswith('-data.js')) \
        if os.path.isdir(os.path.join(dst, 'models')) else []
    import re
    html, n1 = re.subn(r'<!-- BUNDLED-ASSETS[^>]*-->', '<script src="assets/asset-data.js"></script>', html)
    html, n2 = re.subn(r'<!-- BUNDLED-MODELS[^>]*-->',
                       '\n'.join('<script src="models/%s"></script>' % m for m in models), html)
    if n1 != 1 or n2 != 1:
        raise SystemExit('index.html must contain exactly one BUNDLED-ASSETS and one BUNDLED-MODELS marker')
    open(idx, 'w', encoding='utf-8').write(html)
    log('index.html: injected asset bundle + %d model bundles' % len(models))


# ---------------------------------------------------------------- manifest
def patch_manifest(data, version_code, version_name):
    d = bytearray(data)
    sp_hsz, = struct.unpack_from('<H', d, 10)
    cnt, scnt, flags, sstart = struct.unpack_from('<IIII', d, 16)
    if flags & 0x100:
        raise SystemExit('UTF-8 string pool not supported by this patcher')
    offs = struct.unpack_from('<%dI' % cnt, d, 8 + sp_hsz)
    base = 8 + sstart

    def sget(i):
        p = base + offs[i]
        n, = struct.unpack_from('<H', d, p)
        return d[p + 2:p + 2 + 2 * n].decode('utf-16le'), p

    strings = [sget(i)[0] for i in range(cnt)]
    # walk chunks after string pool + resource map
    sp_size, = struct.unpack_from('<I', d, 12)
    off = 8 + sp_size
    done = set()
    while off < len(d):
        ctype, chsz, csize = struct.unpack_from('<HHI', d, off)
        if ctype == 0x0102:  # START_TAG
            name_idx, = struct.unpack_from('<I', d, off + 20)
            astart, asize, acount = struct.unpack_from('<HHH', d, off + 24)
            if strings[name_idx] == 'manifest':
                a0 = off + 16 + astart
                for k in range(acount):
                    p = a0 + k * asize
                    ans, aname, araw = struct.unpack_from('<III', d, p)
                    vsize, vres0, vtype, vdata = struct.unpack_from('<HBBI', d, p + 12)
                    nm = strings[aname]
                    if nm == 'versionCode':
                        struct.pack_into('<I', d, p + 16, version_code)
                        done.add(nm)
                    elif nm == 'versionName':
                        old, sp = sget(araw)
                        if len(old) != len(version_name):
                            raise SystemExit('versionName must keep length %d (old %r)' % (len(old), old))
                        d[sp + 2:sp + 2 + 2 * len(old)] = version_name.encode('utf-16le')
                        done.add(nm)
        off += csize
    if done != {'versionCode', 'versionName'}:
        raise SystemExit('manifest patch failed: %s' % done)
    return bytes(d)


# ---------------------------------------------------------------- zip
def write_aligned_zip(out, entries):
    """entries: list of (arcname, bytes, store:bool). Stored entries are aligned to 4 bytes."""
    with open(out, 'wb') as f:
        central = []
        for name, data, store in entries:
            nameb = name.encode('utf-8')
            crc = zlib.crc32(data) & 0xffffffff
            if store:
                comp, method = data, 0
            else:
                co = zlib.compressobj(9, zlib.DEFLATED, -15)
                comp = co.compress(data) + co.flush()
                method = 8
            off = f.tell()
            extra = b''
            if store:
                data_start = off + 30 + len(nameb)
                pad = (-data_start) % 4
                extra = b'\x00' * pad
            dostime, dosdate = 0, (2026 - 1980) << 9 | 12 << 5 | 12
            f.write(struct.pack('<IHHHHHIIIHH', 0x04034b50, 20, 0, method, dostime, dosdate, crc,
                                len(comp), len(data), len(nameb), len(extra)))
            f.write(nameb)
            f.write(extra)
            f.write(comp)
            central.append((nameb, method, dostime, dosdate, crc, len(comp), len(data), off))
        cd_off = f.tell()
        for nameb, method, dostime, dosdate, crc, csz, usz, off in central:
            f.write(struct.pack('<IHHHHHHIIIHHHHHII', 0x02014b50, 20, 20, 0, method, dostime, dosdate,
                                crc, csz, usz, len(nameb), 0, 0, 0, 0, 0, off))
            f.write(nameb)
        cd_end = f.tell()
        f.write(struct.pack('<IHHHHIIH', 0x06054b50, 0, 0, len(central), len(central),
                            cd_end - cd_off, cd_off, 0))


def check_alignment(apk):
    bad = []
    with zipfile.ZipFile(apk) as z:
        raw = open(apk, 'rb').read()
        for info in z.infolist():
            if info.compress_type != 0:
                continue
            h = info.header_offset
            nlen, elen = struct.unpack_from('<HH', raw, h + 26)
            start = h + 30 + nlen + elen
            if start % 4:
                bad.append(info.filename)
    return bad


# ---------------------------------------------------------------- signing
def ensure_tools():
    os.makedirs(BUILD, exist_ok=True)
    if not os.path.exists(APKSIG):
        log('downloading apksig 2.3.0 from Maven Central')
        subprocess.check_call(['curl', '-sSfL', '-o', APKSIG, APKSIG_URL])
    cls = os.path.join(BUILD, 'SignApk.class')
    src = os.path.join(TOOLS, 'SignApk.java')
    if not os.path.exists(cls) or os.path.getmtime(cls) < os.path.getmtime(src):
        subprocess.check_call(['javac', '-nowarn', '--release', '8', '-cp', APKSIG, '-d', BUILD, src])


def ensure_key():
    ks = os.path.join(KEYDIR, 'escooterpark-release.p12')
    pw_file = os.path.join(KEYDIR, 'keystore-password.txt')
    if not os.path.exists(ks):
        os.makedirs(KEYDIR, exist_ok=True)
        pw = base64.urlsafe_b64encode(os.urandom(18)).decode()
        open(pw_file, 'w').write(pw + '\n')
        log('generating new release key', ks)
        subprocess.check_call(['keytool', '-genkeypair', '-storetype', 'PKCS12', '-keystore', ks,
                               '-storepass', pw, '-keypass', pw, '-alias', 'escooterpark',
                               '-keyalg', 'RSA', '-keysize', '2048', '-validity', '12000',
                               '-dname', 'CN=E-Scooter Park, O=E-Scooter Park Studio'],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    pw = open(pw_file).read().strip()
    return ks, pw


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--version-code', type=int, default=10)
    ap.add_argument('--version-name', default='3.0')
    ap.add_argument('--out', default=os.path.join(ROOT, 'dist', 'E-Scooter-Park-v3.0.apk'))
    ap.add_argument('--stage-only', metavar='DIR', nargs='?', const=os.path.join(BUILD, 'stage', 'www'),
                    help='only build the bundled www folder (what the APK ships) into DIR and stop; '
                         'QA it with: node tools/qa/run.mjs --root DIR --file')
    args = ap.parse_args()
    t0 = time.time()
    if args.stage_only:
        stage(os.path.abspath(args.stage_only))
        log('staged %s  (%.1fs)' % (args.stage_only, time.time() - t0))
        return
    ensure_tools()
    stage_dir = os.path.join(BUILD, 'stage', 'www')
    stage(stage_dir)
    manifest = patch_manifest(open(os.path.join(AND, 'AndroidManifest.xml'), 'rb').read(),
                              args.version_code, args.version_name)
    entries = [('AndroidManifest.xml', manifest, False),
               ('classes.dex', open(os.path.join(AND, 'classes.dex'), 'rb').read(), False),
               ('resources.arsc', open(os.path.join(AND, 'resources.arsc'), 'rb').read(), True),
               ('res/drawable/ic_launcher.png', open(os.path.join(AND, 'res', 'drawable', 'ic_launcher.png'), 'rb').read(), True)]
    files = []
    for dirpath, _, filenames in os.walk(stage_dir):
        for fn in filenames:
            if fn.startswith('.'):
                continue
            p = os.path.join(dirpath, fn)
            files.append(('assets/www/' + os.path.relpath(p, stage_dir).replace(os.sep, '/'), p))
    for arc, p in sorted(files):
        ext = os.path.splitext(arc)[1].lower()
        store = ext in ('.png', '.jpg', '.jpeg', '.webp', '.woff2', '.ogg', '.mp3')
        entries.append((arc, open(p, 'rb').read(), store))
    unsigned = os.path.join(BUILD, 'unsigned.apk')
    write_aligned_zip(unsigned, entries)
    bad = check_alignment(unsigned)
    if bad:
        raise SystemExit('unaligned stored entries: %s' % bad)
    ks, pw = ensure_key()
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    subprocess.check_call([JAVA8, '-cp', APKSIG + os.pathsep + BUILD, 'SignApk', unsigned, args.out, ks, pw, 'escooterpark'])
    bad = check_alignment(args.out)
    if bad:
        raise SystemExit('signed APK has unaligned entries: %s' % bad)
    log('OK %s  %.1f MB  (%.1fs)' % (args.out, os.path.getsize(args.out) / 1e6, time.time() - t0))


if __name__ == '__main__':
    main()
