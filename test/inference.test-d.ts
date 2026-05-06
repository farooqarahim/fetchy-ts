import { describe, expectTypeOf, it } from "vitest";
import {
  type FetchyInstance,
  type HttpError,
  type Method,
  type ResponsePromise
} from "../src/index.js";

interface User {
  id: string;
  email: string;
}

// Pure type-level assertions. `declare const api` never produces runtime code —
// vitest's typecheck phase compiles this file for type errors only. The file
// locks the five spec §10.7 forms against the public surface.

declare const api: FetchyInstance;

describe("types – §10.7 round-trip inference", () => {
  it("form 1: explicit generic flows through .json()", () => {
    expectTypeOf(api.get<User>).returns.toEqualTypeOf<ResponsePromise<User>>();
    expectTypeOf(api.get<User>("/x").json).returns.resolves.toEqualTypeOf<User>();
  });

  it("form 2: no generic stays unknown on .json()", () => {
    expectTypeOf(api.get("/x").json).returns.resolves.toEqualTypeOf<unknown>();
  });

  it("form 3: awaiting yields Response", () => {
    expectTypeOf(api.get<User>("/x")).resolves.toEqualTypeOf<Response>();
  });

  it("form 4: HEAD returns ResponsePromise<never>", () => {
    expectTypeOf(api.head("/x")).toEqualTypeOf<ResponsePromise<never>>();
    expectTypeOf(api.options("/x")).toEqualTypeOf<ResponsePromise<never>>();
  });

  it("form 5: HttpError shape", () => {
    expectTypeOf<HttpError["name"]>().toEqualTypeOf<"HttpError">();
    expectTypeOf<HttpError["status"]>().toEqualTypeOf<number>();
    expectTypeOf<HttpError["response"]>().toEqualTypeOf<Response>();
  });

  it("FetchyInstance has all seven methods plus extend", () => {
    expectTypeOf<FetchyInstance>().toHaveProperty("get");
    expectTypeOf<FetchyInstance>().toHaveProperty("post");
    expectTypeOf<FetchyInstance>().toHaveProperty("put");
    expectTypeOf<FetchyInstance>().toHaveProperty("patch");
    expectTypeOf<FetchyInstance>().toHaveProperty("delete");
    expectTypeOf<FetchyInstance>().toHaveProperty("head");
    expectTypeOf<FetchyInstance>().toHaveProperty("options");
    expectTypeOf<FetchyInstance>().toHaveProperty("extend");
  });

  it("Method union is exhaustive", () => {
    expectTypeOf<Method>().toEqualTypeOf<
      "get" | "post" | "put" | "patch" | "delete" | "head" | "options"
    >();
  });
});
