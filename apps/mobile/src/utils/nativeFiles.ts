import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

/**
 * Writes UTF-8 text into app cache and opens the iOS share sheet.
 */
export async function shareTextFile(
  filename: string,
  content: string,
  mimeType: string,
): Promise<void> {
  const file = new File(Paths.cache, filename);
  file.create({ intermediates: true, overwrite: true });
  await file.write(content);

  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error("当前设备不支持系统分享面板。");
  }
  await Sharing.shareAsync(file.uri, { mimeType });
}

/**
 * Prompts the user to pick a JSON backup file and reads its UTF-8 contents.
 */
export async function pickJsonTextFile(): Promise<{
  name: string;
  text: string;
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["application/json", "public.json", "text/plain", "*/*"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }
  const asset = result.assets[0]!;
  const text = await new File(asset.uri).text();
  return {
    name: asset.name ?? "backup.json",
    text,
  };
}
