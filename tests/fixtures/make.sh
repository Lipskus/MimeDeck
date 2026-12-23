set -eu
cd "$(dirname "$0")"
mkdir -p sources/IT
openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj '/CN=Example S-MIME Test Root' -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' -keyout ca.key -out ca.pem 2>/dev/null
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=Test Recipient/emailAddress=recipient@example.com' -keyout email.key -out email.csr 2>/dev/null
cat > extensions.cnf <<'EXTS'
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=emailProtection
subjectAltName=email:recipient@example.com
EXTS
openssl x509 -req -in email.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 90 -extfile extensions.cnf -out email.pem 2>/dev/null
openssl x509 -in email.pem -outform DER -out sources/recipient.cer
cp email.pem sources/IT/duplicate.cer
cp ca.pem sources/root.cer
printf 'broken certificate' > sources/bad.cer
printf 'not a supported format' > sources/ignore.p12
openssl req -x509 -newkey rsa:2048 -nodes -days 90 -subj '/CN=Untrusted Recipient/emailAddress=other@example.com' -addext 'basicConstraints=critical,CA:FALSE' -addext 'keyUsage=critical,keyEncipherment' -addext 'extendedKeyUsage=emailProtection' -keyout untrusted.key -out sources/untrusted.cer 2>/dev/null
mkdir -p renewals
sed 's/recipient@example.com/second@example.com/' extensions.cnf > second.cnf
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=Second Test Recipient/emailAddress=second@example.com' -keyout second.key -out second.csr 2>/dev/null
openssl x509 -req -in second.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 90 -extfile second.cnf -outform DER -out renewals/second.cer
openssl pkcs12 -export -in email.pem -inkey email.key -out own.p12 -passout pass:test
# New personal key pair for the same identity and a later end date.
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=Renewed Recipient/emailAddress=recipient@example.com' -keyout renewed.key -out renewed.csr 2>/dev/null
openssl x509 -req -in renewed.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 365 -extfile extensions.cnf -out renewed.pem 2>/dev/null
openssl pkcs12 -export -in renewed.pem -inkey renewed.key -out renewed.p12 -passout pass:test
mkdir -p replacement
openssl x509 -req -in second.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 365 -extfile second.cnf -outform DER -out replacement/new.cer 2>/dev/null
