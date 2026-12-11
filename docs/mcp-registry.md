# MCP Registry listing

`server.domain.json` in the repo root describes the remote MCP server at `https://www.esdeveniments.cat/mcp` for the official MCP Registry (registry.modelcontextprotocol.io), under the domain namespace `cat.esdeveniments/`. Publishing it puts the server in the directory people and agent apps search when they add a server.

`server.json` is the second entry, `io.github.Esdeveniments/esdeveniments-cat`. The `Publish to Official MCP Registry` workflow publishes that one with GitHub OIDC. This page covers the domain entry.

Publishing the domain entry needs one step that only the domain owner can do: a DNS TXT record on `esdeveniments.cat`. The CLI proves ownership of the domain, and the registry grants the `cat.esdeveniments/` namespace.

## Verify the domain

`mcp-publisher login` needs a private key in hex. Generate the key pair first and keep both files outside the repo.

```bash
brew install mcp-publisher
umask 077
mkdir -p ~/.config/mcp-publisher && cd ~/.config/mcp-publisher
openssl genpkey -algorithm Ed25519 -out key.pem
openssl pkey -in key.pem -pubout -outform DER | tail -c 32 | base64
printf '%s' "$(openssl pkey -in key.pem -outform DER | tail -c 32 | xxd -p -c 64)" > key.hex
```

The third command prints the public key. Add a TXT record on the apex `esdeveniments.cat` in Cloudflare DNS with the value `v=MCPv1; k=ed25519; p=<public key>`, next to the existing TXT records. Not under `_mcp-auth` or `_mcp-registry`: the registry reads the apex only.

`umask 077` creates both key files readable only by you. For files that already exist, run `chmod 600 ~/.config/mcp-publisher/key.pem ~/.config/mcp-publisher/key.hex`.

The last command writes the private key straight to `key.hex`. Never print the private key to the screen. A key that shows up in a terminal or a chat is no longer safe: run the same commands again for a new pair, put the new public key in DNS, and delete the old TXT record. The registry accepts any published key, so an old record left in place still lets the old key authenticate.

The key commands need OpenSSL 3 or newer (`openssl version`). Stock macOS ships LibreSSL, which cannot generate Ed25519 keys.

The registry docs extract the private key from the text dump with `grep -A3 "priv:"`. On OpenSSL 4.1 that also grabs the `pub` label, so the hex comes out 67 characters long instead of 64. The command above reads the key bytes from the DER output instead.

## Publish

```bash
mcp-publisher login dns --domain esdeveniments.cat --private-key-file ~/.config/mcp-publisher/key.hex
mcp-publisher publish ./server.domain.json
```

Run both from the repo root. The token is saved in `~/.config/mcp-publisher/token.json`.

The entry is linked from `/developers/mcp`, `/developers/mcp.md` and `/llms.txt`, so tools can tie it to this site. `curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=cat.esdeveniments%2Fesdeveniments"` shows it with status `active`.

## Update

Each publication needs a new `version` in `server.domain.json`. Bump it, run the login command again, then `mcp-publisher publish ./server.domain.json`. The login token is short-lived and `publish` does not refresh it.

## Why not the HTTP challenge

The registry fetches `https://esdeveniments.cat/.well-known/mcp-registry-auth` without following redirects, and the apex answers 301 to `www`.
