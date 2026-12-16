import { createServer } from "node:https";
import { readFileSync } from "node:fs";
import { Agent, fetch } from "undici";
import { resolve4, resolve6 } from "node:dns/promises";
import { Address4, Address6 } from "ip-address";
import type { LookupFunction } from "node:net";
const key = readFileSync("/tmp/relaybox-tls/key.pem");
const cert = readFileSync("/tmp/relaybox-tls/cert.pem");

const server = createServer({ key, cert }, (req, res) => {
  console.log("Received request!");
  console.log("Host header:", req.headers.host);
  console.log("Request path:", req.url);

  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("Hello from the local receiver!");
});
server.on("secureConnection", (socket) => {
  console.log("TLS SNI:", socket.servername);
  console.log("Connected IP:", socket.remoteAddress);
});

const hostname = "example.com";
const [ipv4Addresses, ipv6Addresses] = await Promise.all([
  resolve4(hostname),
  resolve6(hostname),
]);

function isGloballyRoutable(address: string): boolean {
  if (Address4.isValid(address)) {
    return new Address4(address).isGlobal();
  }

  if (Address6.isValid(address)) {
    return new Address6(address).isGlobal();
  }

  return false;
}
async function resolveAndValidate(hostname: string): Promise<string[]> {
  const [ipv4, ipv6] = await Promise.all([
    resolve4(hostname).catch((error) => {
      if ((error as NodeJS.ErrnoException).code === "ENODATA") {
        return [];
      }
      throw error;
    }),

    resolve6(hostname).catch((error) => {
      if ((error as NodeJS.ErrnoException).code === "ENODATA") {
        return [];
      }
      throw error;
    }),
  ]);

  const addresses = [...new Set([...ipv4, ...ipv6])];

  if (addresses.length === 0) {
    throw new Error(`No IP addresses found for ${hostname}`);
  }

  const blockedAddresses = addresses.filter(
    (address) => !isGloballyRoutable(address),
  );

  if (blockedAddresses.length > 0) {
    throw new Error(
      `${hostname} resolved to non-global addresses: ${blockedAddresses.join(", ")}`,
    );
  }

  return addresses;
}

try {
  const addresses = await resolveAndValidate(hostname);
  console.log("Validated addresses:", addresses);
} catch (error) {
  console.error("DNS validation failed:", error);
}
/* const testAddresses = [
  "8.8.8.8",
  "127.0.0.1",
  "10.0.0.1",
  "169.254.169.254",
  "2606:4700:10::ac42:93f3",
  "::1",
  "fc00::1",
  "fe80::1",
  "::ffff:127.0.0.1",
];

for (const address of testAddresses) {
  console.log(address, isGloballyRoutable(address));
} */

//console.log("Resolved addresses:", addresses);
console.log("Resolved addresses:", ipv4Addresses, ipv6Addresses);
const validatedAddress = "127.0.0.1";
function createPinnedLookup(addresses: string[]): LookupFunction {
  return (_hostname, options, callback) => {
    if (addresses.length === 0) {
      throw new Error("Cannot create pinned lookup without addresses");
    }
    console.log("custom dns lookup invoked");

    const results = addresses.map((address) => ({
      address,
      family: Address4.isValid(address) ? 4 : 6,
    }));
    if (options.all) {
      callback(null, results);
      return;
    }

    const first = results[0];
    callback(null, first.address, first.family);
  };
}
const dispatcher = new Agent({
  connect: {
    lookup: createPinnedLookup(["127.0.0.1"]),
    ca: cert,
  },
});

server.listen(0, "127.0.0.1", async () => {
  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Could not determine server address");
  }

  console.log(`Receiver listening on port ${address.port}`);
  const response = await fetch(`https://relaybox.test:${address.port}/webook`, {
    dispatcher,
  });
  console.log("Response:", await response.text());

  await dispatcher.close();
  server.close();
});
