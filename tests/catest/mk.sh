set -eu
openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj '/CN=Lab Root' -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' -keyout r.key -out authorities/root.crt
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=Lab Intermediate' -keyout i.key -out i.csr
printf '%s\n' 'basicConstraints=critical,CA:TRUE,pathlen:0' 'keyUsage=critical,keyCertSign,cRLSign' >i.cnf
openssl x509 -req -in i.csr -CA authorities/root.crt -CAkey r.key -CAcreateserial -days 300 -extfile i.cnf -out authorities/intermediate.pem
openssl x509 -req -in ../fixtures/email.csr -CA authorities/intermediate.pem -CAkey i.key -CAcreateserial -days 90 -extfile ../fixtures/extensions.cnf -outform DER -out recipients/test.cer
