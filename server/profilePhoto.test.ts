import { beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { PROFILE_PHOTO_MAX_BASE64, PROFILE_PHOTO_MAX_BYTES, PROFILE_PHOTO_PREFIX } from "../shared/profilePhoto";

vi.mock("./db", () => ({ getUserById: vi.fn(), updateUserProfile: vi.fn() }));
import * as db from "./db";

const user = { id: 7, name: "Ana", email: "ana@example.com", role: "user", password: "hash" };
const caller = (logado = true) =>
  appRouter.createCaller({
    user: logado ? user : null,
    req: { protocol: "https", headers: {}, get: () => undefined },
    res: { cookie: () => {}, clearCookie: () => {} },
  } as unknown as TrpcContext);
const jpeg = (tamanho: number) => {
  const bytes = Buffer.alloc(tamanho, 1);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  return bytes.toString("base64");
};

beforeEach(() => vi.clearAllMocks());

describe("auth.uploadProfilePhoto", () => {
  it("grava a foto só no usuário logado e não devolve a senha", async () => {
    const data = jpeg(1000);
    vi.mocked(db.getUserById).mockResolvedValue({ ...user, profilePhoto: PROFILE_PHOTO_PREFIX + data } as any);
    const result = await caller().auth.uploadProfilePhoto({ data });
    expect(db.updateUserProfile).toHaveBeenCalledWith(7, { profilePhoto: PROFILE_PHOTO_PREFIX + data });
    expect(result.user?.profilePhoto).toBe(PROFILE_PHOTO_PREFIX + data);
    expect(result.user).not.toHaveProperty("password");
  });

  it("a maior foto aceita cabe na coluna TEXT", async () => {
    expect(PROFILE_PHOTO_PREFIX.length + PROFILE_PHOTO_MAX_BASE64).toBeLessThanOrEqual(65_535);
    await caller().auth.uploadProfilePhoto({ data: jpeg(PROFILE_PHOTO_MAX_BYTES) });
    expect(db.updateUserProfile).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["grande demais", jpeg(PROFILE_PHOTO_MAX_BYTES + 3)],
    ["que não é JPEG", Buffer.from("<svg onload=alert(1)>").toString("base64")],
    ["fora de base64", '/9j/"><script>'],
    ["vazia", ""],
  ])("recusa foto %s", async (_nome, data) => {
    await expect(caller().auth.uploadProfilePhoto({ data })).rejects.toThrow();
    expect(db.updateUserProfile).not.toHaveBeenCalled();
  });

  it("exige login", async () => {
    await expect(caller(false).auth.uploadProfilePhoto({ data: jpeg(100) })).rejects.toThrow();
    expect(db.updateUserProfile).not.toHaveBeenCalled();
  });
});
