import { resolve4, resolve6 } from "node:dns/promises";
import { isIP } from "node:net";
import type { LookupFunction } from "node:net";
import type { LookupAddress } from "node:dns";
import { Address4, Address6 } from "ip-address";

export function isGloballyRoutable(address: string): boolean {
  const family = isIP(address);

  if (family === 4) {
    return new Address4(address).isGlobal();
  }

  if (family === 6) {
    return new Address6(address).isGlobal();
  }

  return false;
}

export async function resolveAndValidate(
  input: string | URL,
): Promise<LookupAddress[]> {
  const url =
    input instanceof URL || /^[a-z][a-z\d+.-]*:\/\//i.test(input)
      ? new URL(input)
      : null;

  if (url && isConfiguredMockReceiver(url)) {
    return [{ address: "127.0.0.1", family: 4 }];
  }

  const rawHost =
    url instanceof URL
      ? url.hostname
      : input instanceof URL
        ? input.hostname
        : String(input);

  const normalizedHostname = rawHost.replace(/^\[|\]$/g, "");

  // IP literals don't require DNS resolution.
  const literalFamily = isIP(normalizedHostname);

  if (literalFamily !== 0) {
    if (!isGloballyRoutable(normalizedHostname)) {
      throw new Error(`Non-global destination: ${normalizedHostname}`);
    }

    return [{ address: normalizedHostname, family: literalFamily }];
  }

  const resolveSafely = async (
    resolver: () => Promise<string[]>,
  ): Promise<string[]> => {
    try {
      return await resolver();
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENODATA"
      ) {
        return [];
      }

      throw error;
    }
  };

  const [ipv4, ipv6] = await Promise.all([
    resolveSafely(() => resolve4(normalizedHostname)),
    resolveSafely(() => resolve6(normalizedHostname)),
  ]);

  const addresses: LookupAddress[] = [
    ...ipv4.map((address) => ({ address, family: 4 })),
    ...ipv6.map((address) => ({ address, family: 6 })),
  ];

  const uniqueAddresses = addresses.filter(
    (current, index, all) =>
      all.findIndex((candidate) => candidate.address === current.address) ===
      index,
  );

  if (uniqueAddresses.length === 0) {
    throw new Error(`No IP addresses found for ${normalizedHostname}`);
  }

  const blockedAddresses = uniqueAddresses.filter(
    ({ address }) => !isGloballyRoutable(address),
  );

  if (blockedAddresses.length > 0) {
    throw new Error(
      `Non-global DNS answers for ${normalizedHostname}: ${blockedAddresses
        .map(({ address }) => address)
        .join(", ")}`,
    );
  }

  return uniqueAddresses;
}

export function createPinnedLookup(addresses: LookupAddress[]): LookupFunction {
  if (addresses.length === 0) {
    throw new Error("Cannot create pinned lookup without addresses");
  }

  return (_hostname, options, callback) => {
    const matchingAddresses = options.family
      ? addresses.filter(({ family }) => family === options.family)
      : addresses;

    if (matchingAddresses.length === 0) {
      callback(
        new Error("No validated addresses for requested IP family"),
        "",
        4,
      );
      return;
    }

    if (options.all) {
      callback(null, matchingAddresses);
      return;
    }

    const first = matchingAddresses[0];
    callback(null, first.address, first.family);
  };
}

function isConfiguredMockReceiver(url: URL): boolean {
  if (
    process.env.NODE_ENV !== "development" &&
    process.env.NODE_ENV !== "test"
  ) {
    return false;
  }
  const configuredUrl = process.env.MOCK_RECEIVER_URL;
  if (!configuredUrl || url.username || url.password) {
    return false;
  }
  try {
    const mockUrl = new URL(configuredUrl);
    if (
      mockUrl.protocol !== "http:" ||
      mockUrl.hostname !== "127.0.0.1" ||
      mockUrl.username ||
      mockUrl.password ||
      mockUrl.pathname !== "/" ||
      mockUrl.search ||
      mockUrl.hash
    ) {
      return false;
    }
    return url.origin === mockUrl.origin;
  } catch {
    return false;
  }
}
