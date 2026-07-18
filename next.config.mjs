/** @type {import('next').NextConfig} */
const nextConfig = {
  // tesseract.js は worker/wasm をファイルパスで解決するためバンドル対象から外す
  serverExternalPackages: ["tesseract.js"],
};

export default nextConfig;
