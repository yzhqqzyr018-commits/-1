import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;

import java.io.File;
import java.io.FileInputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.Collections;
import java.util.List;

/**
 * Signs an APK with APK Signature Scheme v1 + v2 (v2 is mandatory for targetSdk >= 30) and
 * verifies the result. apksig 2.3.0 (the newest on Maven Central) needs a Java 8 runtime. Usage:
 *   java -cp apksig.jar:. SignApk <in.apk> <out.apk> <keystore.p12> <storepass> <alias>
 */
public class SignApk {
    public static void main(String[] a) throws Exception {
        if (a.length != 5) {
            System.err.println("usage: SignApk in.apk out.apk keystore.p12 storepass alias");
            System.exit(2);
        }
        File in = new File(a[0]), out = new File(a[1]);
        KeyStore ks = KeyStore.getInstance("PKCS12");
        try (FileInputStream f = new FileInputStream(a[2])) { ks.load(f, a[3].toCharArray()); }
        PrivateKey key = (PrivateKey) ks.getKey(a[4], a[3].toCharArray());
        X509Certificate cert = (X509Certificate) ks.getCertificate(a[4]);
        List<X509Certificate> certs = Collections.singletonList(cert);
        ApkSigner.SignerConfig sc = new ApkSigner.SignerConfig.Builder("CERT", key, certs).build();
        new ApkSigner.Builder(Collections.singletonList(sc))
                .setInputApk(in).setOutputApk(out)
                .setMinSdkVersion(23)
                .setV1SigningEnabled(true).setV2SigningEnabled(true)
                .build().sign();
        ApkVerifier.Result r = new ApkVerifier.Builder(out).build().verify();
        System.out.println("verified=" + r.isVerified() + " v1=" + r.isVerifiedUsingV1Scheme() + " v2=" + r.isVerifiedUsingV2Scheme());
        for (ApkVerifier.IssueWithParams e : r.getErrors()) System.out.println("ERROR: " + e);
        for (ApkVerifier.IssueWithParams w : r.getWarnings()) System.out.println("WARN: " + w);
        if (!r.isVerified() || !r.isVerifiedUsingV2Scheme()) System.exit(1);
    }
}
