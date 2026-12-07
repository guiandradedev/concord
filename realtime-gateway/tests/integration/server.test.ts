import { setTimeout as delay } from "node:timers/promises";
import type { AddressInfo } from "node:net";
import type { Server as HttpServer } from "node:http";
import type { Server as SocketServer } from "socket.io";
import { io as createClient, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ConnectedUsers } from "../../src/sessions/connected-users";
import { createSocketServer } from "../../src/socket/server";

const ASYNC_TIMEOUT_MS = 2_000;

describe("Socket server integration", () => {
  let users: ConnectedUsers;
  let httpServer: HttpServer;
  let socketServer: SocketServer;
  let baseUrl: string;
  let clients: Socket[];

  beforeEach(async () => {
    users = new ConnectedUsers();
    clients = [];

    const server = createSocketServer(users);
    httpServer = server.httpServer;
    socketServer = server.io;

    await new Promise<void>((resolve, reject) => {
      const handleError = (error: Error) => reject(error);

      httpServer.once("error", handleError);
      httpServer.listen(0, "127.0.0.1", () => {
        httpServer.off("error", handleError);
        resolve();
      });
    });

    const address = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    for (const client of clients) {
      client.disconnect();
    }

    await new Promise<void>((resolve) => {
      socketServer.close(() => resolve());
    });
  });

  it("responde ao health check por HTTP", async () => {
    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("registra uma conexão Socket.IO autenticada", async () => {
    const client = await connectClient("user-1");

    await waitUntil(
      () => users.socketsOf("user-1").includes(client.id ?? ""),
      "a conexão não foi registrada",
    );

    expect(users.socketsOf("user-1")).toEqual([client.id]);
  });

  it("remove o usuário quando o cliente Socket.IO desconecta", async () => {
    const client = await connectClient("user-1");

    await waitUntil(
      () => users.socketsOf("user-1").length === 1,
      "a conexão não foi registrada",
    );

    client.disconnect();

    await waitUntil(
      () => users.socketsOf("user-1").length === 0,
      "a desconexão não foi processada",
    );

    expect(users.socketsOf("user-1")).toEqual([]);
  });

  async function connectClient(userId: string): Promise<Socket> {
    const client = createClient(baseUrl, {
      auth: { userId },
      autoConnect: false,
      forceNew: true,
      reconnection: false,
      transports: ["websocket"],
    });

    clients.push(client);

    return new Promise<Socket>((resolve, reject) => {
      const timeout = setTimeout(() => {
        client.disconnect();
        reject(new Error("tempo limite excedido ao conectar o cliente Socket.IO"));
      }, ASYNC_TIMEOUT_MS);

      client.once("connect", () => {
        clearTimeout(timeout);
        resolve(client);
      });

      client.once("connect_error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });

      client.connect();
    });
  }
});

async function waitUntil(condition: () => boolean, errorMessage: string): Promise<void> {
  const deadline = Date.now() + ASYNC_TIMEOUT_MS;

  while (Date.now() < deadline) {
    if (condition()) {
      return;
    }

    await delay(10);
  }

  throw new Error(errorMessage);
}
