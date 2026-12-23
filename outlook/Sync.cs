using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace MimeDeck
{
    public static class Sync
    {
        public static bool Eligible(Finding row)
        {
            return (row.Status == "In date" || row.Status == "Expires soon") &&
                (row.Store == "Missing" || row.Store == "Present");
        }

        public static bool Trusted(X509Certificate2 cert)
        {
            using (var chain = new X509Chain())
            {
                chain.ChainPolicy.ApplicationPolicy.Add(new Oid("1.3.6.1.5.5.7.3.4"));
                chain.ChainPolicy.RevocationMode = X509RevocationMode.Online;
                chain.ChainPolicy.RevocationFlag = X509RevocationFlag.ExcludeRoot;
                chain.ChainPolicy.UrlRetrievalTimeout = TimeSpan.FromSeconds(8);
                return chain.Build(cert) && chain.ChainElements.Count > 1;
            }
        }

        public static byte[] Verify(string folder, Finding row, DateTime now, Func<X509Certificate2,bool> trust)
        {
            if (!Eligible(row) || Path.GetFileName(row.File) != row.File) throw new InvalidDataException();
            var path = Path.Combine(folder, row.File);
            if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) throw new InvalidDataException();
            using (var cert = Audit.Read(path))
            {
                var email = cert.GetNameInfo(X509NameType.EmailName, false);
                var state = Audit.Inspect(cert, email, now);
                if (Audit.Fingerprint(cert) != row.Sha256 || email != row.Email ||
                    (state != "In date" && state != "Expires soon")) throw new InvalidDataException();
                if (!trust(cert)) throw new CryptographicException();
                return cert.RawData;
            }
        }

        public static bool Add(X509Store store, byte[] der)
        {
            using (var cert = new X509Certificate2(der))
            {
                if (cert.HasPrivateKey || !cert.RawData.SequenceEqual(der)) throw new InvalidDataException();
                if (Contains(store, der)) return false;
                store.Add(cert);
                if (!Contains(store, der)) throw new IOException();
                return true;
            }
        }

        static bool Contains(X509Store store, byte[] der)
        {
            bool found = false;
            foreach (var item in store.Certificates)
                using (item) found |= item.RawData.SequenceEqual(der);
            return found;
        }

        public static string Recipient(string email, X509Certificate2Collection certificates, DateTime now,
            Func<X509Certificate2,bool> trust)
        {
            if (string.IsNullOrWhiteSpace(email) || !email.Contains("@")) return "Unknown";
            var matches = new HashSet<string>();
            foreach (var cert in certificates)
            {
                if (!string.Equals(email, cert.GetNameInfo(X509NameType.EmailName, false), StringComparison.OrdinalIgnoreCase)) continue;
                var state = Audit.Inspect(cert, email, now);
                if ((state == "In date" || state == "Expires soon") && trust(cert)) matches.Add(Audit.Fingerprint(cert));
            }
            return matches.Count == 0 ? "Missing" : matches.Count == 1 ? "Present" : "Multiple";
        }
    }
}
