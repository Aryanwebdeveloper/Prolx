"use client";

import { useCallback, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { Camera, Loader2, Trash2, Upload, ZoomIn } from "lucide-react";
import { toast } from "sonner";
import { updateProfilePhotoAction } from "@/app/dashboard/workspaces/people-actions";
import { EmployeeAvatar } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

async function getCroppedBlob(imageSrc: string, pixelCrop: Area): Promise<Blob> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = imageSrc;
  });

  const canvas = document.createElement("canvas");
  const size = 512;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    size,
    size
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Failed to encode image"));
      },
      "image/webp",
      0.9
    );
  });
}

export function ProfilePhotoUploader({
  name,
  currentUrl,
  targetUserId,
  orgId,
  workspace,
  onUpdated,
}: {
  name: string;
  currentUrl?: string | null;
  targetUserId?: string;
  orgId?: string;
  workspace?: string;
  onUpdated?: (newUrl: string | null) => void;
}) {
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [saving, setSaving] = useState(false);

  const onCropComplete = useCallback((_: Area, pixels: Area) => {
    setCroppedAreaPixels(pixels);
  }, []);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Please select a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be smaller than 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPreviewSrc(reader.result as string);
      setCrop({ x: 0, y: 0 });
      setZoom(1);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  async function handleSaveCrop() {
    if (!previewSrc || !croppedAreaPixels) return;
    setSaving(true);
    try {
      const blob = await getCroppedBlob(previewSrc, croppedAreaPixels);
      const fd = new FormData();
      fd.set("file", new File([blob], "avatar.webp", { type: "image/webp" }));
      if (targetUserId) fd.set("targetUserId", targetUserId);
      if (orgId) fd.set("orgId", orgId);
      if (workspace) fd.set("workspace", workspace);
      fd.set("actionType", "upload");

      const res = await updateProfilePhotoAction(fd);
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success(res.success ?? "Profile photo updated.");
        setPreviewSrc(null);
        onUpdated?.(res.data ?? null);
      }
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to crop and upload image.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove() {
    setSaving(true);
    try {
      const fd = new FormData();
      if (targetUserId) fd.set("targetUserId", targetUserId);
      if (orgId) fd.set("orgId", orgId);
      if (workspace) fd.set("workspace", workspace);
      fd.set("actionType", "remove");
      const res = await updateProfilePhotoAction(fd);
      if (res.error) toast.error(res.error);
      else {
        toast.success("Profile photo removed.");
        onUpdated?.(null);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      <EmployeeAvatar name={name} src={currentUrl} size="lg" />
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border bg-background px-3 py-1.5 text-xs font-medium shadow-sm transition-colors hover:bg-muted">
          <Camera size={14} className="text-[#008C83]" aria-hidden="true" />
          <span>{currentUrl ? "Replace Photo" : "Upload Photo"}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={handleFileChange}
            disabled={saving}
          />
        </label>
        {currentUrl && (
          <Button type="button" variant="ghost" size="sm" onClick={handleRemove} disabled={saving} className="text-red-600 hover:text-red-700">
            <Trash2 size={13} className="mr-1" aria-hidden="true" />
            Remove
          </Button>
        )}
      </div>

      <Dialog open={Boolean(previewSrc)} onOpenChange={(open) => !open && setPreviewSrc(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Crop &amp; Position Profile Photo</DialogTitle>
            <DialogDescription>Adjust the square framing for your Prolx OS avatar.</DialogDescription>
          </DialogHeader>
          <div className="relative h-72 w-full overflow-hidden rounded-xl bg-slate-950">
            {previewSrc && (
              <Cropper
                image={previewSrc}
                crop={crop}
                zoom={zoom}
                aspect={1}
                cropShape="round"
                showGrid={false}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={onCropComplete}
              />
            )}
          </div>
          <div className="flex items-center gap-3">
            <ZoomIn size={15} className="text-muted-foreground" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.1}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              aria-label="Zoom"
              className="w-full accent-[#008C83]"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPreviewSrc(null)} disabled={saving}>
              Cancel
            </Button>
            <Button type="button" onClick={handleSaveCrop} disabled={saving} className="bg-[#008C83] text-white hover:bg-[#00736B]">
              {saving ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Upload size={14} className="mr-1.5" />}
              Save Photo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

