// Police des images créées à la compilation (partage, icône). Liberation Sans, licence OFL.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const load = (file) => readFile(join(process.cwd(), "app/_fonts", file));
export async function imageFonts() {
  const [bold, regular] = await Promise.all([load("LiberationSans-Bold.ttf"), load("LiberationSans-Regular.ttf")]);
  return [{ name: "Liberation", data: bold, weight: 700 }, { name: "Liberation", data: regular, weight: 400 }];
}
