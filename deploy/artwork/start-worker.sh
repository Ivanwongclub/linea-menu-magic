#!/bin/sh
# Run on the host from the compose directory. The token is scoped to the converter.
set -eu
tag=${1:?release tag}
docker image inspect "wincyc-converter:$tag" >/dev/null
install -d -m 700 .artwork-queue
docker exec -i wincyc-uat-storage-1 node <<'JS' >.artwork-queue/next.jwt
const {createHmac}=require("crypto");
const key=process.env.AUTH_JWT_SECRET || process.env.PGRST_JWT_SECRET || process.env.JWT_SECRET;
if(!key)throw Error("Missing signing key");
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const now=Math.floor(Date.now()/1000);
const msg=enc({alg:"HS256",typ:"JWT"})+"."+enc({role:"winc_converter",iss:"supabase",iat:now,exp:now+365*86400});
console.log(msg+"."+createHmac("sha256",key).update(msg).digest("base64url"));
JS
chmod 444 .artwork-queue/next.jwt
mv .artwork-queue/next.jwt .artwork-queue/worker.jwt
docker run -d --name wincyc-uat-artwork --restart unless-stopped --network wincyc-uat_default --memory 2g --cpus 1 --cap-drop=ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:size=1m,mode=1777 -v "$PWD/.artwork-queue/worker.jwt:/run/worker.jwt:ro" "wincyc-converter:$tag"
