// Importé en premier : les modules partagés lisent process.env dès leur chargement.
import process from "node:process";
(globalThis as { process?: unknown }).process ??= process;
