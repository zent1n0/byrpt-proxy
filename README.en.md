# BYRPT Reverse Proxy

[简体中文](README.md)

A BYRPT reverse proxy running on Cloudflare Workers. Use it only if you are authorized to access BYRPT and follow the site's rules and content permissions.

One Worker serves two nested hostnames. The primary hostname proxies downloads, RSS, and OSS resources by default. The `direct.` subdomain lets clients reach those resources directly by default. The Worker proxies ordinary pages on both hostnames.

## Prerequisites

- **Cloudflare Zero Trust Free.** Set up Zero Trust in the same Cloudflare account where you will deploy the Worker. The project reaches Gateway through the default Workers VPC network, `cf1:network`. [Workers VPC documentation](https://developers.cloudflare.com/workers-vpc/configuration/vpc-networks/)
- An active Cloudflare DNS zone in that account and two nested hostnames available for Worker Custom Domains, such as `byrpt.example.com` and `direct.byrpt.example.com`.
- A local copy of the project, npm, and a Node.js version supported by Wrangler 4.

## Manual deployment

1. **Set up the Cloudflare Dashboard.** Add your domain, update its nameservers as instructed, and wait for the DNS zone to become active. In **Zero Trust**, create an organization and select **Free**. Under **Traffic controls → Traffic settings → Proxy and inspection**, enable Gateway proxying for TCP, keep TLS decryption off, and confirm that your Gateway policies allow the upstream connections.
2. **Install dependencies and copy the configuration from the project root.**

   ```sh
   npm install
   cp config/wrangler.example.toml wrangler.toml
   ```

   In the root `wrangler.toml`, set the Worker name and replace `PUBLIC_HOST`, `DIRECT_HOST`, and the two matching `routes.pattern` values. `DIRECT_HOST` must be `PUBLIC_HOST` prefixed with `direct.`. Keep the template's `EGRESS` binding and `cf1:network`.
3. **Sign in, check the configuration, and deploy.** Wrangler bundles `src/index.js` directly. Cloudflare configures DNS records and issues certificates when the Custom Domains are attached. If deployment reports a VPC binding permission error, use credentials with Worker deployment permissions and **Connectivity Directory Admin**. [Custom Domains documentation](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

   ```sh
   npx wrangler login
   npm test
   npx wrangler deploy --dry-run
   npm run deploy
   ```

4. **Verify the deployment.** Confirm that the Worker has both Custom Domains and the `EGRESS` binding in the Dashboard. Open `/login` on both hostnames in a browser and verify that the page and its assets load.

## Maintenance documentation

Run `npm run build` to generate a standalone ES module at `dist/worker.js` when you need a single-file bundle.

- [Deployment details and troubleshooting (Chinese)](docs/deployment.md)
- [Architecture and routing (Chinese)](docs/architecture.md)
- [Resource inventory (Chinese)](docs/resource-inventory.md)
- [Contributor and agent guide (Chinese)](AGENTS.md)
- [License](LICENSE)
