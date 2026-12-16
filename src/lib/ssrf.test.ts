import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { resolve4, resolve6 } from "node:dns/promises";

import {
  createPinnedLookup,
  isGloballyRoutable,
  resolveAndValidate,
} from "./ssrf.js";

vi.mock("node:dns/promises", () => ({
  resolve4: vi.fn(),
  resolve6: vi.fn(),
}));

const mockedResolve4 = vi.mocked(resolve4);
const mockedResolve6 = vi.mocked(resolve6);

function dnsError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("MOCK_RECEIVER_URL", "http://127.0.0.1:4001");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isGloballyRoutable", () => {
  it.each(["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"])(
    "allows globally routable address %s",
    (address) => {
      expect(isGloballyRoutable(address)).toBe(true);
    },
  );

  it.each([
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "192.0.2.1",
    "198.18.0.1",
    "224.0.0.1",
    "0.0.0.0",
    "::1",
    "fc00::1",
    "fe80::1",
    "2001:db8::1",
    "::ffff:127.0.0.1",
    "64:ff9b::7f00:1", // NAT64 embedding 127.0.0.1
    "2002:7f00:1::", // 6to4 embedding 127.0.0.1
  ])("blocks non-global address %s", (address) => {
    expect(isGloballyRoutable(address)).toBe(false);
  });

  it("rejects an invalid IP address", () => {
    expect(isGloballyRoutable("not-an-ip")).toBe(false);
  });
});

describe("resolveAndValidate", () => {
  it("accepts an IPv4 literal without performing DNS resolution", async () => {
    const result = await resolveAndValidate("8.8.8.8");

    expect(result).toEqual([{ address: "8.8.8.8", family: 4 }]);

    expect(mockedResolve4).not.toHaveBeenCalled();
    expect(mockedResolve6).not.toHaveBeenCalled();
  });

  it("rejects a private IP literal", async () => {
    await expect(resolveAndValidate("127.0.0.1")).rejects.toThrow(
      "Non-global destination",
    );

    expect(mockedResolve4).not.toHaveBeenCalled();
    expect(mockedResolve6).not.toHaveBeenCalled();
  });

  it("accepts a hostname with public IPv4 and IPv6 answers", async () => {
    mockedResolve4.mockResolvedValue(["8.8.8.8"]);
    mockedResolve6.mockResolvedValue(["2606:4700:4700::1111"]);

    const result = await resolveAndValidate("example.test");

    expect(result).toEqual([
      { address: "8.8.8.8", family: 4 },
      { address: "2606:4700:4700::1111", family: 6 },
    ]);
  });

  it("accepts a hostname when one address family has no records", async () => {
    mockedResolve4.mockResolvedValue(["8.8.8.8"]);
    mockedResolve6.mockRejectedValue(dnsError("ENODATA"));

    const result = await resolveAndValidate("example.test");

    expect(result).toEqual([{ address: "8.8.8.8", family: 4 }]);
  });

  it("rejects a hostname if any DNS answer is non-global", async () => {
    mockedResolve4.mockResolvedValue(["8.8.8.8"]);
    mockedResolve6.mockResolvedValue(["::1"]);

    await expect(resolveAndValidate("example.test")).rejects.toThrow(
      "Non-global DNS answers",
    );
  });

  it("rejects a hostname with no DNS answers", async () => {
    mockedResolve4.mockRejectedValue(dnsError("ENODATA"));
    mockedResolve6.mockRejectedValue(dnsError("ENODATA"));

    await expect(resolveAndValidate("example.test")).rejects.toThrow(
      "No IP addresses found",
    );
  });

  it("propagates DNS resolution errors other than ENODATA", async () => {
    mockedResolve4.mockRejectedValue(dnsError("ENOTFOUND"));
    mockedResolve6.mockRejectedValue(dnsError("ENODATA"));

    await expect(resolveAndValidate("example.test")).rejects.toThrow(
      "ENOTFOUND",
    );
  });

  it("removes duplicate DNS answers", async () => {
    mockedResolve4.mockResolvedValue(["8.8.8.8", "8.8.8.8"]);
    mockedResolve6.mockRejectedValue(dnsError("ENODATA"));

    const result = await resolveAndValidate("example.test");

    expect(result).toEqual([{ address: "8.8.8.8", family: 4 }]);
  });
  it("accepts an IPv6 literal without performing DNS resolution", async () => {
    const result = await resolveAndValidate("2606:4700:4700::1111");

    expect(result).toEqual([{ address: "2606:4700:4700::1111", family: 6 }]);

    expect(mockedResolve4).not.toHaveBeenCalled();
    expect(mockedResolve6).not.toHaveBeenCalled();
  });
});

describe("createPinnedLookup", () => {
  it("returns an address matching the requested IP family", async () => {
    const lookup = createPinnedLookup([
      { address: "8.8.8.8", family: 4 },
      { address: "2606:4700:4700::1111", family: 6 },
    ]);

    const result = await new Promise<{
      address: string;
      family: number;
    }>((resolve, reject) => {
      lookup("example.test", { family: 4 }, (error, address, family) => {
        if (error) {
          reject(error);
          return;
        }

        if (Array.isArray(address)) {
          resolve(address[0]);
          return;
        }

        if (family === undefined) {
          reject(new Error("DNS lookup returned no address family"));
          return;
        }

        resolve({ address, family });
      });
    });

    expect(result).toEqual({
      address: "8.8.8.8",
      family: 4,
    });
  });

  it("rejects a lookup when no validated address matches the requested family", async () => {
    const lookup = createPinnedLookup([{ address: "8.8.8.8", family: 4 }]);

    await expect(
      new Promise<void>((resolve, reject) => {
        lookup("example.test", { family: 6 }, (error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      }),
    ).rejects.toThrow("No validated addresses for requested IP family");
  });

  it("does not allow creating a lookup with an empty address list", () => {
    expect(() => createPinnedLookup([])).toThrow(
      "Cannot create pinned lookup without addresses",
    );
  });
  it("allows the configured mock receiver origin", async () => {
    const result = await resolveAndValidate("http://127.0.0.1:4001/webhooks");

    expect(result).toEqual([{ address: "127.0.0.1", family: 4 }]);

    expect(mockedResolve4).not.toHaveBeenCalled();
    expect(mockedResolve6).not.toHaveBeenCalled();
  });

  it("rejects a loopback destination on a different port", async () => {
    await expect(resolveAndValidate("http://127.0.0.1:4002")).rejects.toThrow(
      "Non-global destination",
    );

    expect(mockedResolve4).not.toHaveBeenCalled();
    expect(mockedResolve6).not.toHaveBeenCalled();
  });

  it("does not allow the mock receiver bypass in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    await expect(resolveAndValidate("http://127.0.0.1:4001")).rejects.toThrow(
      "Non-global destination",
    );

    expect(mockedResolve4).not.toHaveBeenCalled();
    expect(mockedResolve6).not.toHaveBeenCalled();
  });

  it("rejects mock receiver URLs containing credentials", async () => {
    await expect(
      resolveAndValidate("http://user:password@127.0.0.1:4001"),
    ).rejects.toThrow("Non-global destination");

    expect(mockedResolve4).not.toHaveBeenCalled();
    expect(mockedResolve6).not.toHaveBeenCalled();
  });
  it("rejects a mock receiver configuration containing credentials", async () => {
    vi.stubEnv("MOCK_RECEIVER_URL", "http://user:password@127.0.0.1:4001");

    await expect(resolveAndValidate("http://127.0.0.1:4001")).rejects.toThrow(
      "Non-global destination",
    );
  });
  it("does not allow the mock receiver bypass in unrecognised environments", async () => {
    vi.stubEnv("NODE_ENV", "staging");

    await expect(
      resolveAndValidate("http://127.0.0.1:4001/webhooks"),
    ).rejects.toThrow(/Non-global destination/);

    expect(resolve4).not.toHaveBeenCalled();
    expect(resolve6).not.toHaveBeenCalled();
  });
  it("returns all validated addresses when all is true", () => {
    const addresses = [
      { address: "8.8.8.8", family: 4 },
      { address: "2606:4700:4700::1111", family: 6 },
    ];

    const lookup = createPinnedLookup(addresses);
    const callback = vi.fn();

    lookup("example.com", { all: true }, callback);

    expect(callback).toHaveBeenCalledWith(null, addresses);
  });
});
