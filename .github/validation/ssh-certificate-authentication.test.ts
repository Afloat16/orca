import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";
import { runProcess } from "@orca/process-host";
import { afterEach, describe, expect, it, vi } from "vitest";
import ssh2 from "ssh2";
import { SshConnection } from "./ssh-connection";
import { findSystemSsh } from "../system-transport/system-ssh-binary";
import { initSshHostKeyStoreFile, trustHostKey } from "../host-keys/ssh-host-key-store";

// Actual certificate-only authentication: no fake ssh2 client or OpenSSH replies. A local sshd is required.
const sshdPath =
  process.env.ORCA_CERT_TEST_SSHD_PATH ??
  ["/usr/sbin/sshd", "/usr/local/sbin/sshd", "/opt/homebrew/sbin/sshd"].find(existsSync);
const sshPath = findSystemSsh();
const cleanup: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const close of cleanup.reverse()) {
    await close();
  }
  cleanup.length = 0;
  vi.unstubAllEnvs();
});

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }
  const closed = once(child, "close");
  child.kill("SIGTERM");
  await closed;
}

async function command(program: string, args: string[], env?: NodeJS.ProcessEnv): Promise<string> {
  const result = await runProcess({ program, args, env, timeoutMs: 10_000 });
  if (result.code !== 0 || result.timedOut) {
    throw new Error(`${program} failed: ${result.stderr}`);
  }
  return result.stdout;
}

async function unusedPort(): Promise<number> {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("No fixture listener address");
  }
  const closed = once(server, "close");
  server.close();
  await closed;
  return address.port;
}

type Identity =
  | "configured certificate"
  | "companion certificate"
  | "agent certificate"
  | "plain key";

type FixtureOptions = {
  password?: "only" | "with publickey" | "keyboard alternative";
  trust?: "store" | "changed store" | "known hosts override";
  keyboardAlternative?: boolean;
  certificateMfa?: boolean;
  encrypted?: boolean;
  certificateToken?: boolean;
  hostKeyAlias?: string;
  delayedDiscovery?: "certificate" | "unavailable";
};
const PASSWORD = "fixture-only-password";
const PASSPHRASE = "fixture-only-passphrase";
const observations = new WeakMap<
  SshConnection,
  {
    prompts: string[];
    serverLog: () => string;
    discovery?: { entered: string; release: string; finished: string };
  }
>();

async function connectionFixture(
  identity: Identity,
  options: FixtureOptions = {},
): Promise<SshConnection> {
  if (!sshdPath || !sshPath) {
    throw new Error("OpenSSH client and server are required");
  }
  // The runner's nested TMPDIR can exceed the agent socket's Unix path limit.
  const dir = await mkdtemp(join(process.cwd(), "orca-cert-"));
  cleanup.push(() => rm(dir, { recursive: true, force: true }));
  const port = await unusedPort();
  const username = (await command("/usr/bin/id", ["-un"])).trim();
  initSshHostKeyStoreFile(join(dir, "host-keys.json"));
  const keygen = join(dirname(sshPath), "ssh-keygen");
  const key = join(dir, "identity");
  const ca = join(dir, "ca");
  const host = join(dir, "host");
  const previousHost = join(dir, "previous-host");
  for (const path of [key, ca, host, previousHost]) {
    await command(keygen, [
      "-q",
      "-t",
      "ed25519",
      "-N",
      options.encrypted && path === key ? PASSPHRASE : "",
      "-f",
      path,
    ]);
  }
  await command(keygen, [
    "-q",
    "-s",
    ca,
    "-I",
    "orca-test",
    "-n",
    username,
    "-V",
    "-1m:+1h",
    `${key}.pub`,
  ]);
  const hostPublic = (await readFile(`${host}.pub`, "utf8")).trim();
  const knownHosts = join(dir, "known_hosts");
  await writeFile(
    knownHosts,
    options.trust && options.trust !== "known hosts override"
      ? ""
      : `${options.hostKeyAlias ?? `[127.0.0.1]:${port}`} ${hostPublic}\n`,
  );
  if (options.trust) {
    const trustedPath = options.trust === "store" ? host : previousHost;
    const [keyType, encoded] = (await readFile(`${trustedPath}.pub`, "utf8")).trim().split(/\s+/);
    if (!keyType || !encoded) {
      throw new Error("The fixture host key is missing");
    }
    await trustHostKey({ host: "127.0.0.1", port, keyType, key: Buffer.from(encoded, "base64") });
  }
  const authorized = join(dir, "authorized_keys");
  await writeFile(authorized, identity === "plain key" ? await readFile(`${key}.pub`) : "");
  const serverConfig = join(dir, "sshd_config");
  await writeFile(
    serverConfig,
    [
      `Port ${port}`,
      "ListenAddress 127.0.0.1",
      `HostKey "${host}"`,
      `PidFile "${dir}/sshd.pid"`,
      `AuthorizedKeysFile "${authorized}"`,
      `TrustedUserCAKeys "${ca}.pub"`,
      "PasswordAuthentication no",
      `KbdInteractiveAuthentication ${options.keyboardAlternative || options.certificateMfa ? "yes" : "no"}`,
      `AuthenticationMethods ${options.certificateMfa ? "publickey,keyboard-interactive" : options.keyboardAlternative ? "any" : "publickey"}`,
      "UsePAM yes",
      "StrictModes no",
      "LogLevel VERBOSE",
    ].join("\n"),
  );
  let serverLog = "";
  if (options.password) {
    const passwordServer = new ssh2.Server({ hostKeys: [await readFile(host)] }, (peer) => {
      peer.on("authentication", (request) => {
        if (request.method === "password" && request.password === PASSWORD) {
          request.accept();
        } else if (
          request.method === "keyboard-interactive" &&
          options.password === "keyboard alternative"
        ) {
          request.prompt([{ prompt: "Password: ", echo: false }], (answers) => {
            if (answers[0] === PASSWORD) request.accept();
            else request.reject(["publickey", "keyboard-interactive"]);
          });
        } else {
          request.reject(
            options.password === "only"
              ? ["password"]
              : options.password === "keyboard alternative"
                ? ["publickey", "keyboard-interactive"]
                : ["publickey", "password"],
          );
        }
      });
      peer.on("session", (acceptSession) => {
        acceptSession().on("exec", (acceptExec) => {
          const channel = acceptExec();
          channel.write("certificate-authenticated");
          channel.exit(0);
          channel.end();
        });
      });
    });
    passwordServer.listen(port, "127.0.0.1");
    await once(passwordServer, "listening");
    cleanup.push(() => new Promise<void>((resolve) => passwordServer.close(() => resolve())));
  } else {
    const server = spawn(sshdPath, ["-D", "-e", "-f", serverConfig], {
      stdio: ["ignore", "ignore", "pipe"],
    });
    cleanup.push(() => stop(server));
    await new Promise<void>((resolve, reject) => {
      server.stderr?.on("data", (data: Buffer) => {
        serverLog += data.toString();
        if (serverLog.includes("Server listening on")) {
          resolve();
        }
      });
      server.once("error", reject);
      server.once("exit", () => reject(new Error(`sshd exited: ${serverLog}`)));
    });
  }
  let identityAgent = "none";
  let identityFile = key;
  const certificateOptions: string[] = [];
  if (identity === "configured certificate") {
    const certificate = join(
      dir,
      options.certificateToken
        ? `${options.hostKeyAlias ?? "certificate-fixture"}-cert.pub`
        : "login certificate.pub",
    );
    await rename(`${key}-cert.pub`, certificate);
    certificateOptions.push(
      `CertificateFile "${options.certificateToken ? join(dir, "%k-cert.pub") : certificate}"`,
    );
  } else if (identity === "agent certificate") {
    identityAgent = join(dir, "agent.sock");
    const agent = spawn(join(dirname(sshPath), "ssh-agent"), ["-D", "-a", identityAgent], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    cleanup.push(() => stop(agent));
    await new Promise<void>((resolve, reject) => {
      let stderr = "";
      agent.stderr?.on("data", (data: Buffer) => {
        stderr += data.toString();
      });
      agent.stdout?.once("data", () => resolve());
      agent.once("error", reject);
      agent.once("exit", () =>
        reject(new Error(`ssh-agent exited before publishing its socket: ${stderr}`)),
      );
    });
    await command(join(dirname(sshPath), "ssh-add"), [key], {
      ...process.env,
      SSH_AUTH_SOCK: identityAgent,
    });
    identityFile = "none";
    await rm(key);
    await rm(`${key}.pub`);
    await rm(`${key}-cert.pub`);
  } else if (identity === "plain key") {
    // A certificate alongside this key must stay disabled by the explicit CertificateFile none.
    certificateOptions.push("CertificateFile none");
  }
  const clientConfig = join(dir, "ssh_config");
  await writeFile(
    clientConfig,
    [
      "Host certificate-fixture",
      "HostName 127.0.0.1",
      `Port ${port}`,
      `User ${username}`,
      `IdentityFile "${identityFile}"`,
      `IdentityAgent "${identityAgent}"`,
      ...(options.hostKeyAlias ? [`HostKeyAlias ${options.hostKeyAlias}`] : []),
      ...certificateOptions,
      `UserKnownHostsFile "${knownHosts}"`,
      "GlobalKnownHostsFile none",
      options.trust ? "StrictHostKeyChecking accept-new" : "StrictHostKeyChecking yes",
      "ControlMaster no",
      "ControlPath none",
      "BatchMode yes",
    ].join("\n"),
  );
  // Pin only the external OpenSSH config, without changing HOME or any user SSH files.
  const wrapper = join(dir, "ssh");
  await writeFile(
    wrapper,
    '#!/bin/sh\nexec "$ORCA_CERT_TEST_SSH" -F "$ORCA_CERT_TEST_CONFIG" "$@"\n',
    { mode: 0o700 },
  );
  let discovery: { entered: string; release: string; finished: string } | undefined;
  if (options.delayedDiscovery) {
    discovery = {
      entered: join(dir, "discovery-entered"),
      release: join(dir, "discovery-release"),
      finished: join(dir, "discovery-finished"),
    };
    await writeFile(
      join(dir, "ssh-add"),
      '#!/bin/sh\n: > "$ORCA_CERT_DISCOVERY_ENTERED"\nn=400\nwhile [ ! -f "$ORCA_CERT_DISCOVERY_RELEASE" ] && [ "$n" -gt 0 ]; do sleep 0.01; n=$((n - 1)); done\nresult=1\nif [ -f "$ORCA_CERT_DISCOVERY_RELEASE" ] && [ "$ORCA_CERT_DISCOVERY_RESULT" = certificate ]; then "$ORCA_CERT_TEST_SSH_ADD" "$@"; result=$?; fi\n: > "$ORCA_CERT_DISCOVERY_FINISHED"\nexit "$result"\n',
      { mode: 0o700 },
    );
    vi.stubEnv("ORCA_CERT_DISCOVERY_ENTERED", discovery.entered);
    vi.stubEnv("ORCA_CERT_DISCOVERY_RELEASE", discovery.release);
    vi.stubEnv("ORCA_CERT_DISCOVERY_FINISHED", discovery.finished);
    vi.stubEnv("ORCA_CERT_DISCOVERY_RESULT", options.delayedDiscovery);
    vi.stubEnv("ORCA_CERT_TEST_SSH_ADD", join(dirname(sshPath), "ssh-add"));
  } else {
    await symlink(join(dirname(sshPath), "ssh-add"), join(dir, "ssh-add"));
  }
  vi.stubEnv("ORCA_SYSTEM_SSH_PATH", wrapper);
  vi.stubEnv("ORCA_CERT_TEST_SSH", sshPath);
  vi.stubEnv("ORCA_CERT_TEST_CONFIG", clientConfig);
  const prompts: string[] = [];
  const connection = new SshConnection(
    {
      id: "certificate-fixture",
      label: "certificate-fixture",
      configHost: "certificate-fixture",
      host: "127.0.0.1",
      port,
      username,
      source: "ssh-config",
      systemSshConnectionReuse: false,
    },
    {
      onStateChange: () => {},
      onCredentialRequest: async (_target, kind) => {
        prompts.push(kind);
        if (options.encrypted && kind === "passphrase") return PASSPHRASE;
        return options.password && kind === "password" ? PASSWORD : null;
      },
    },
  );
  observations.set(connection, { prompts, serverLog: () => serverLog, discovery });
  cleanup.push(() => connection.disconnect());
  return connection;
}

describe.skipIf(process.platform === "win32" || !sshdPath || !sshPath)(
  "OpenSSH certificate authentication",
  () => {
    it("connects and executes with a configured certificate", async () => {
      await authenticateAndExecute("configured certificate");
    }, 20_000);
    it("connects and executes with an automatic companion certificate", async () => {
      await authenticateAndExecute("companion certificate");
    }, 20_000);
    it("connects and executes using only the certificate and key retained by an isolated agent", async () => {
      await authenticateAndExecute("agent certificate");
    }, 20_000);
    it("keeps plain-key authentication on ssh2 when CertificateFile none disables the companion", async () => {
      const connection = await authenticateAndExecute("plain key");
      expect(connection.getClient()).not.toBeNull();
    }, 20_000);

    it.each(["only", "with publickey"] as const)(
      "keeps Orca password recovery with an unrelated agent certificate (%s)",
      async (password) => {
        const connection = await connectionFixture("agent certificate", { password });
        await connection.connect();
        expect(connection.getClient()).not.toBeNull();
        const channel = await connection.execWithClosedStdin("printf certificate-authenticated");
        const output: Buffer[] = [];
        channel.on("data", (data: Buffer) => output.push(data));
        const [code] = await once(channel, "close");
        expect(code).toBe(0);
        expect(Buffer.concat(output).toString()).toBe("certificate-authenticated");
        expect(connection.getSystemSshBuildArgsOptions().verifiedHostKey).toBeUndefined();
      },
      20_000,
    );
    it("uses the accepted Orca store key for the certificate session and removes its pin on disconnect", async () => {
      const connection = await connectionFixture("agent certificate", { trust: "store" });
      await connection.connect();
      const pin = connection.getSystemSshBuildArgsOptions().verifiedHostKey;
      expect(pin).toBeDefined();
      expect(existsSync(pin!.file)).toBe(true);
      const channel = await connection.execWithClosedStdin("printf certificate-authenticated");
      const output: Buffer[] = [];
      channel.on("data", (data: Buffer) => output.push(data));
      const [code] = await once(channel, "close");
      expect(code).toBe(0);
      expect(Buffer.concat(output).toString()).toBe("certificate-authenticated");
      const disconnected = connection.disconnect();
      expect(connection.isDisposed()).toBe(true);
      expect(connection.getState().status).toBe("disconnected");
      await disconnected;
      expect(existsSync(pin!.file)).toBe(false);
    }, 20_000);
    it("preserves a known_hosts-approved rotation over an older Orca store key", async () => {
      const connection = await connectionFixture("agent certificate", {
        trust: "known hosts override",
      });
      await connection.connect();
      expect(connection.usesSystemSshTransport()).toBe(true);
    }, 20_000);
    it("refuses an unapproved host-key rotation before certificate authentication", async () => {
      const connection = await connectionFixture("agent certificate", { trust: "changed store" });
      await expect(connection.connect()).rejects.toThrow(
        "The key changed since you last connected",
      );
      expect(connection.getSystemSshBuildArgsOptions().verifiedHostKey).toBeUndefined();
    }, 20_000);
    it.each([undefined, "explicit-fixture-alias"])(
      "preserves CertificateFile percent-k semantics through the verified pin (%s)",
      async (hostKeyAlias) => {
        const connection = await connectionFixture("configured certificate", {
          certificateToken: true,
          hostKeyAlias,
        });
        await connection.connect();
        expect(connection.usesSystemSshTransport()).toBe(true);
        const channel = await connection.execWithClosedStdin("printf certificate-authenticated");
        const output: Buffer[] = [];
        channel.on("data", (data: Buffer) => output.push(data));
        const [code] = await once(channel, "close");
        expect(code).toBe(0);
        expect(Buffer.concat(output).toString()).toBe("certificate-authenticated");
      },
      20_000,
    );
    it("tries the agent certificate before an alternative first-factor keyboard challenge", async () => {
      const connection = await connectionFixture("agent certificate", {
        keyboardAlternative: true,
      });
      await connection.connect();
      expect(connection.usesSystemSshTransport()).toBe(true);
      expect(observations.get(connection)!.prompts).toEqual([]);
    }, 20_000);
    it("restores the keyboard challenge when the unrelated agent certificate is rejected", async () => {
      const connection = await connectionFixture("agent certificate", {
        password: "keyboard alternative",
      });
      await connection.connect();
      expect(connection.getClient()).not.toBeNull();
      expect(observations.get(connection)!.prompts).toEqual(["password"]);
      expect(connection.getSystemSshBuildArgsOptions().verifiedHostKey).toBeUndefined();
    }, 20_000);
    it("restores an alternative keyboard challenge after an encrypted certificate-key retry", async () => {
      const connection = await connectionFixture("configured certificate", {
        encrypted: true,
        password: "keyboard alternative",
      });
      await connection.connect();
      expect(connection.getClient()).not.toBeNull();
      expect(observations.get(connection)!.prompts).toEqual(["passphrase", "password"]);
      expect(connection.getSystemSshBuildArgsOptions().verifiedHostKey).toBeUndefined();
    }, 20_000);
    it("retains ordinary encrypted plain-key recovery on ssh2", async () => {
      const connection = await connectionFixture("plain key", { encrypted: true });
      await connection.connect();
      expect(connection.getClient()).not.toBeNull();
      expect(observations.get(connection)!.prompts).toEqual(["passphrase"]);
    }, 20_000);
    it("reports the unlocked-agent requirement after retrying an encrypted certificate key", async () => {
      const connection = await connectionFixture("configured certificate", { encrypted: true });
      await expect(connection.connect()).rejects.toThrow(
        "encrypted certificate keys must already be unlocked in ssh-agent",
      );
      expect(observations.get(connection)!.prompts).toEqual(["passphrase"]);
      expect(connection.getState().status).toBe("auth-failed");
      expect(connection.getClient()).toBeNull();
      expect(connection.getSystemSshBuildArgsOptions().verifiedHostKey).toBeUndefined();
    }, 20_000);
    it("refuses to claim success when the real server requires a certificate plus an interactive factor", async () => {
      const connection = await connectionFixture("agent certificate", { certificateMfa: true });
      await expect(connection.connect()).rejects.toThrow("interactive factor is not supported");
      expect(observations.get(connection)!.serverLog()).toMatch(/Partial publickey/);
      expect(connection.getState().status).toBe("auth-failed");
      expect(connection.getClient()).toBeNull();
      expect(connection.getSystemSshBuildArgsOptions().verifiedHostKey).toBeUndefined();
    }, 20_000);
    it.each(["certificate", "unavailable"] as const)(
      "ignores late certificate discovery after disconnect (%s)",
      async (delayedDiscovery) => {
        const connection = await connectionFixture("agent certificate", {
          keyboardAlternative: true,
          delayedDiscovery,
        });
        const fixture = observations.get(connection)!;
        const lateErrors: unknown[] = [];
        const onUnhandled = (error: unknown) => {
          lateErrors.push(error);
        };
        process.on("unhandledRejection", onUnhandled);
        try {
          const connected = connection.connect().then(
            () => "unexpectedly-connected",
            (error) => error,
          );
          await vi.waitFor(() => expect(existsSync(fixture.discovery!.entered)).toBe(true), {
            timeout: 5000,
          });
          await connection.disconnect();
          await writeFile(fixture.discovery!.release, "release");
          expect(await connected).toBeInstanceOf(Error);
          await vi.waitFor(() => expect(existsSync(fixture.discovery!.finished)).toBe(true), {
            timeout: 5000,
          });
          await new Promise((resolve) => setTimeout(resolve, 50));
          expect(lateErrors).toEqual([]);
          expect(fixture.prompts).toEqual([]);
          expect(connection.getState().status).toBe("disconnected");
          expect(connection.getClient()).toBeNull();
          expect(connection.usesSystemSshTransport()).toBe(false);
          expect(connection.getSystemSshBuildArgsOptions().verifiedHostKey).toBeUndefined();
        } finally {
          process.off("unhandledRejection", onUnhandled);
          await writeFile(fixture.discovery!.release, "release");
        }
      },
      20_000,
    );
  },
);

async function authenticateAndExecute(identity: Identity): Promise<SshConnection> {
  const connection = await connectionFixture(identity);
  await connection.connect();
  const channel = await connection.execWithClosedStdin("printf certificate-authenticated");
  const output: Buffer[] = [];
  channel.on("data", (data: Buffer) => output.push(data));
  const [code] = await once(channel, "close");
  expect(code).toBe(0);
  expect(Buffer.concat(output).toString()).toBe("certificate-authenticated");
  return connection;
}
