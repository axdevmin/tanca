#!/bin/bash
# Déploie Tanca sur C3PO depuis le dernier main de axdevmin/tanca.
# À copier dans c3po-stack/stacks/tanca/deployer.sh, puis sur le serveur dans
# /opt/stacks/tanca/deployer.sh (root:root, 0755).
#
# Appelé par le workflow GitHub à chaque fusion sur main :
#     sudo /opt/stacks/tanca/deployer.sh
#
# Préalables, une seule fois :
#     sudo git clone https://github.com/axdevmin/tanca.git /opt/stacks/tanca/src
#     sudo mkdir -p /opt/stacks/tanca/data && sudo chown 1000:1000 /opt/stacks/tanca/data
#     jeton Portainer dans /opt/stacks/tanca/.portainer-token (0600)
set -euo pipefail

SOURCE=/opt/stacks/tanca/src
DONNEES=/opt/stacks/tanca/data
URL=https://tanca.availl.fr/healthz
STACK=tanca
JETON=/opt/stacks/tanca/.portainer-token

echo "=== Tanca — déploiement depuis main ==="

LIBRE=$(df --output=avail -BG / | tail -1 | tr -dc '0-9')
if [ "$LIBRE" -lt 3 ]; then
  echo "ABANDON : seulement ${LIBRE} Go libres, il en faut 3." >&2
  exit 1
fi

# Photo de la base avant toute mise à jour (petite : quelques Mo).
PHOTO="/opt/stacks/tanca/avant-deploiement-$(date +%Y%m%d-%H%M%S).tar.gz"
tar -czf "$PHOTO" -C /opt/stacks/tanca data
ls -1t /opt/stacks/tanca/avant-deploiement-*.tar.gz 2>/dev/null | tail -n +8 | xargs -r rm -f
echo "  données sauvegardées : $(basename "$PHOTO")"

git -C "$SOURCE" fetch --quiet origin main
git -C "$SOURCE" checkout --quiet --force origin/main
COMMIT=$(git -C "$SOURCE" rev-parse --short HEAD)
VERSION=$(python3 -c "import json;print(json.load(open('$SOURCE/package.json'))['version'])")
echo "  source : $COMMIT, version $VERSION"

echo "  construction de tanca:$VERSION-$COMMIT ..."
if ! docker build -q -t "tanca:$VERSION-$COMMIT" "$SOURCE" > /dev/null 2>/tmp/tanca-build-err; then
  echo "ECHEC de la construction. Rien n'a été déployé." >&2
  tail -20 /tmp/tanca-build-err >&2
  exit 1
fi

if docker image inspect tanca:courant >/dev/null 2>&1; then
  docker tag tanca:courant tanca:precedent
fi
docker tag "tanca:$VERSION-$COMMIT" tanca:courant
echo "$VERSION $COMMIT $(date -Is)" > /opt/stacks/tanca/VERSION

redeployer() {
  python3 - "$JETON" "$STACK" <<'PY'
import json, sys, urllib.request
jeton = open(sys.argv[1]).read().strip()
base = "https://portainer.availl.fr"
def appel(chemin, methode="GET", corps=None):
    req = urllib.request.Request(base + chemin, method=methode,
        data=json.dumps(corps).encode() if corps is not None else None,
        headers={"X-API-Key": jeton, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.status, r.read().decode()
s = {x["Name"]: x for x in json.loads(appel("/api/stacks")[1])}[sys.argv[2]]
f = json.loads(appel("/api/stacks/%d/file" % s["Id"])[1])["StackFileContent"]
code, _ = appel("/api/stacks/%d?endpointId=%d" % (s["Id"], s["EndpointId"]), "PUT",
    {"StackFileContent": f, "Env": s.get("Env") or [], "Prune": False})
print("  Portainer : HTTP %s" % code)
PY
}

echo "  recréation du conteneur ..."
redeployer

for essai in $(seq 1 20); do
  sleep 3
  CODE=$(curl -s -o /dev/null -w '%{http_code}' -m 10 "$URL" 2>/dev/null || true)
  if [ "$CODE" = "200" ]; then
    echo "  OK — $URL répond 200 après $((essai * 3)) s ; version $VERSION ($COMMIT)"
    docker image prune -f >/dev/null 2>&1 || true
    exit 0
  fi
done

echo "ECHEC : $URL ne répond pas (dernier code : ${CODE:-aucun})." >&2
if docker image inspect tanca:precedent >/dev/null 2>&1; then
  echo "Retour arrière vers tanca:precedent ..." >&2
  docker tag tanca:precedent tanca:courant
  redeployer
  echo "Revenu à la version précédente. Données d'avant : $PHOTO" >&2
fi
exit 1
