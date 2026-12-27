import { expect, it } from "vitest";
import { isAppleDouble } from "./filetype";

it("isAppleDouble", () => {
  expect(["._photo.jpg", "._.DS_Store", "photo.jpg", ".env", "_a.txt", "a._b"].filter(isAppleDouble)).toEqual(["._photo.jpg", "._.DS_Store"]);
});
