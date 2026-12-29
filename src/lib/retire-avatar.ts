import "server-only";
import { v2 as cloudinary } from "cloudinary";
// Only call with the prior URL read from an authorized profile update.
export async function retireAvatar(url: string) {
  const key = url.match(/\/prolx\/avatars\/([a-zA-Z0-9_-]+)\.[a-zA-Z]+$/)?.[1];
  if (key)
    await cloudinary.uploader
      .destroy("prolx/avatars/" + key)
      .catch(() => console.warn("Old avatar retained"));
}
