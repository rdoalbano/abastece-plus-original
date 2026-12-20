import dotenv from "dotenv";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

dotenv.config({
  path: fileURLToPath(new URL("./.env", import.meta.url)),
});

const {
  AUTO_DATA_API_BASE_URL,
  AUTO_DATA_API_KEY,
  AUTO_DATA_API_SECRET,
} = process.env;

const baseUrl = AUTO_DATA_API_BASE_URL.replace(/\/$/, "");

const headers = {
  "X-API-Key": AUTO_DATA_API_KEY,
  "X-API-Secret": AUTO_DATA_API_SECRET,
};

async function exportarCatalogo() {
  try {
    const response = await fetch(
      `${baseUrl}/catalog/vehicles?marca=TOYOTA&page=1&page_size=10`,
      { headers },
    );

    if (!response.ok) {
      throw new Error(`Erro HTTP: ${response.status}`);
    }

    const data = await response.json();

    const vehicles = data?.data?.data?.items;

    if (!Array.isArray(vehicles) || vehicles.length === 0) {
      throw new Error("Nenhum veículo encontrado.");
    }

    const vehicle = vehicles.find((v) =>
      /flex|gasolina|etanol|diesel/i.test(v.combustivel_tipo || ""),
    );

    if (!vehicle) {
      throw new Error("Nenhum veículo a combustão encontrado.");
    }

    const detailResponse = await fetch(
      `${baseUrl}/catalog/vehicles/${vehicle.id}`,
      { headers },
    );

    if (!detailResponse.ok) {
      throw new Error(`Erro HTTP: ${detailResponse.status}`);
    }

    const details = await detailResponse.json();

    await writeFile(
      new URL("./amostra-consumo.json", import.meta.url),
      JSON.stringify(details, null, 2),
      "utf8",
    );

    console.log("Arquivo amostra-consumo.json criado com sucesso!");
  } catch (error) {
    console.error("Erro:", error.message);
  }
}

exportarCatalogo();