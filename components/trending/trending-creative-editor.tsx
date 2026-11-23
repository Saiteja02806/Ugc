"use client";
import localFont from "next/font/local";
import { CarouselManualText, CarouselTextControls } from "./carousel-text-controls";
import {
  TRENDING_ACTION_BUTTON_CLASS,
  TRENDING_BUTTON_SURFACE_CLASS,
} from "./trending-button-styles";
import { createCarouselManualLayout, resolveCarouselManualTextStyle } from "@/lib/carousel/manual-text";
import { applyCarouselBodyTextEdit, getCarouselTextOverflowSlides, type CarouselTextEditScope } from "@/lib/trending/carousel-body-text-edit";
import { CAROUSEL_BODY_FONT_SIZE, CAROUSEL_HEADING_FONT_SIZE, CAROUSEL_HOOK_FONT_SIZE, CAROUSEL_TEXT_BLOCK_GAP, getCarouselBodyBlocks } from "@/lib/carousel/text-presentation";
import { getCarouselEditHookFontSize } from "@/lib/carousel/edit-cover-typography";
import { CAROUSEL_BODY_FONT_WEIGHT, CAROUSEL_COVER_FONT_WEIGHT, CAROUSEL_HEADING_FONT_WEIGHT, CAROUSEL_STATEMENT_FONT_WEIGHT, CAROUSEL_HOOK_LINE_HEIGHT, CAROUSEL_TEXT_OUTLINE_WIDTH } from "@/lib/carousel/cover-typography";

import {
  Check,
  ChevronLeft,
  ChevronRight,
  Film,
  Folder,
  FolderOpen,
  ImagePlus,
  Move,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { Spinner } from "@/components/ui/spinner";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import { Badge } from "@/components/ui/badge";
import { CarouselDraggableOverlay } from "@/components/trending/carousel-draggable-overlay";
import { CarouselSlideImageSection, type CarouselSlideImagePreview } from "@/components/trending/carousel-slide-image-section";
import { applyCarouselSlideImage, restoreOriginalCarouselBackground } from "@/lib/trending/carousel-slide-image-selection";
import { WallTextSavedImage } from "@/components/trending/wall-text-saved-image";
import { WallTextEditOverlay, WallTextWidthControl } from "@/components/trending/wall-text-edit-overlay";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { useAuth } from "@/contexts/auth-context";
import { pollInForeground } from "@/lib/http/foreground-polling";
import { readCreativeEdit, readCarouselEditStatus, submitCreativeEdit } from "@/lib/trending/creative-edit-client";
import { refreshTrendingCarouselEdit } from "@/lib/trending/carousel-edit-refresh";
import type { MediaAsset } from "@/lib/media/types";
import {
  clampNormalizedTextPosition,
  createHookEditContent,
  createWallTextEditContent,
  updateWallTextEditBox,
  type NormalizedTextPosition,
  type TrendingCarouselEditContent,
  type TrendingCarouselEditSlide,
  type TrendingCreativeEditContent,
  type TrendingCreativeEditRecord,
  type TrendingHookEditContent,
  type TrendingWallTextEditContent,
} from "@/lib/trending/creative-edit-contract";
import {
  selectEntireLibrary,
  selectExactVideo,
  updateSourceChoiceForPreview,
  type CreativeEditSourceChoice,
} from "@/lib/trending/creative-edit-source-selection";
import type { TrendingFeedItem } from "@/lib/trending/feed-items";
import {
  createHookTextLayout,
  HOOK_TEXT_BROWSER_FONT_FAMILY,
  HOOK_TEXT_FONT_WEIGHT,
  HOOK_TEXT_MAXIMUM_CHARACTERS,
  HOOK_TEXT_MAXIMUM_LINES,
  HOOK_TEXT_MAXIMUM_WORDS,
  HOOK_TEXT_MINIMUM_CHARACTERS,
  HOOK_TEXT_MINIMUM_WORDS,
  HOOK_TEXT_OUTLINE_COLOR,
  HOOK_TEXT_OUTLINE_WIDTH,
  type HookTextLayout,
} from "@/lib/trending/hook-text-layout";
import {
  TRENDING_TEXT_COLOR_OPTIONS,
  type TrendingTextColor,
} from "@/lib/trending/text-color";
import {
  getWallTextEditorTypography,
  getWallTextLetterSpacing,
  getWallTextReviewCardCappedDimension,
  getWallTextProportionalPreviewDimension,
  WALL_TEXT_INLINE_SAFE_PADDING,
  WALL_TEXT_LINE_HEIGHT_FACTOR,
  WALL_TEXT_SECTION_GAP,
  WALL_TEXT_OUTLINE_WIDTH,
  WALL_TEXT_RASTER_EDGE_GUARD,
} from "@/lib/trending/wall-text-visual-style";
import { getWallTextManualBlocks, validateWallTextManualCopy, WALL_TEXT_MANUAL_MAX_CHARACTERS } from "@/lib/trending/wall-text-manual-copy";
import { getWallTextRenderBlocks } from "@/lib/trending/wall-text-types";
import { cn } from "@/lib/utils";

// Keep the existing catalogue for saved edits and generation context, while
// keeping the Hook library picker out of the customer editor.
const CAROUSEL_EDITOR_HOOK_LIBRARY_VISIBLE = false;

const carouselInter = localFont({
  src: "../../worker/src/assets/fonts/Inter-VariableFont_wght.ttf",
  display: "swap",
  variable: "--font-carousel-inter",
  weight: "100 900",
});

type CreativeAssetGroup = {
  createdAt: string;
  id: string;
  mediaType: "video";
  name: string;
  updatedAt: string;
};

type MediaResponse =
  | { assets: MediaAsset[]; ok: true }
  | { error?: string; ok?: false };
type GroupsResponse =
  | { groups: CreativeAssetGroup[]; ok: true }
  | { error?: string; ok?: false };
type GroupAssetsResponse =
  | {
      assets: Array<{ addedAt: string; asset: MediaAsset }>;
      group: CreativeAssetGroup;
      ok: true;
    }
  | { error?: string; ok?: false };
type CarouselProductAsset = {
  businessProfileId: string;
  categorySlug: string;
  createdAt: string;
  fileName: string;
  height: number;
  id: string;
  libraryAssetId: string;
  storageKey: string;
  url: string;
  width: number;
};

type CarouselProductAssetsResponse =
  | { assets: CarouselProductAsset[]; ok: true }
  | { error?: string; ok?: false };

type CarouselProductAssetUploadResponse =
  | {
      assetId: string;
      ok: true;
      requiredHeaders: Record<string, string>;
      storageKey: string;
      uploadUrl: string;
    }
  | { error?: string; ok?: false };

type CarouselProductAssetCompleteResponse =
  | { asset: CarouselProductAsset; deduplicated: boolean; ok: true }
  | { error?: string; ok?: false };

type CarouselHyperHookAsset = {
  height: number;
  id: string;
  name: string;
  url: string;
  width: number;
};

type CarouselHyperHooksResponse =
  | {
      assets: CarouselHyperHookAsset[];
      folder: {
        assetCount: number;
        description: string;
        id: "hyper-hooks";
        name: string;
      };
      ok: true;
    }
  | { error?: string; ok?: false };

export function TrendingCreativeEditor({
  item,
  onClose,
  onSaved,
}: {
  item: TrendingFeedItem | null;
  onClose: () => void;
  onSaved: (edit: TrendingCreativeEditRecord) => void;
}) {
  const { user } = useAuth();
  const ownerId = user?.uid ?? "";
  const scopeKey = JSON.stringify([ownerId, item?.format, item?.assignmentId, item?.creativeId]);
  const session = useRef<object | null>(null);
  const callbacks = useRef({ onSaved, onClose });
  useLayoutEffect(() => { callbacks.current = { onSaved, onClose }; }, [onSaved, onClose]);
  useLayoutEffect(() => {
    session.current = {};
    return () => { session.current = null; };
  }, [scopeKey]);
  const [edit, setEdit] = useState<TrendingCreativeEditRecord | null>(null);
  const [content, setContent] = useState<TrendingCreativeEditContent | null>(
    null,
  );
  const [initialContent, setInitialContent] =
    useState<TrendingCreativeEditContent | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [textEditScope, setTextEditScope] = useState<CarouselTextEditScope>("body");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [groups, setGroups] = useState<CreativeAssetGroup[]>([]);
  const [groupAssets, setGroupAssets] = useState<Record<string, MediaAsset[]>>(
    {},
  );
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [assetsError, setAssetsError] = useState<string | null>(null);
  const [productAssets, setProductAssets] = useState<CarouselProductAsset[]>([]);
  const [productAssetsLoading, setProductAssetsLoading] = useState(false);
  const [productAssetsUploading, setProductAssetsUploading] = useState(false);
  const [slideImageUploading, setSlideImageUploading] = useState(false);
  const [slideImagePreview, setSlideImagePreview] = useState<CarouselSlideImagePreview | null>(null);
  const slideImageBusyRef = useRef(false);
  const [productAssetsError, setProductAssetsError] = useState<string | null>(
    null,
  );
  const [hyperHookAssets, setHyperHookAssets] = useState<
    CarouselHyperHookAsset[]
  >([]);
  const [hyperHookAssetsLoading, setHyperHookAssetsLoading] = useState(false);
  const [hyperHookAssetsError, setHyperHookAssetsError] = useState<
    string | null
  >(null);
  const [hyperHookFolderOpen, setHyperHookFolderOpen] = useState(false);
  const [folderView, setFolderView] = useState<
    "folders" | "creative-assets" | "group"
  >("folders");
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [loadingGroupId, setLoadingGroupId] = useState<string | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<MediaAsset | null>(null);
  const [sourceChoice, setSourceChoice] = useState<
    CreativeEditSourceChoice | null | undefined
  >(undefined);
  const [protectedHookPreviewUrl, setProtectedHookPreviewUrl] = useState<
    string | null
  >(null);
  const groupRequestRef = useRef(0);
  const productAssetInputRef = useRef<HTMLInputElement>(null);
  const editorLoadSequence = useRef(0);
  const renderPending = edit?.format === "carousel" && (edit.renderState === "queued" || edit.renderState === "rendering");
  const carouselUnchanged = edit?.format === "carousel" && content?.format === "carousel" &&
    JSON.stringify(toPatchPayload(edit, content, undefined)) === JSON.stringify(toPatchPayload(edit, edit.content, undefined));
  const latestEditor = useRef(edit);
  useLayoutEffect(() => { latestEditor.current = edit; }, [edit]);

  const loadEditor = useCallback(async () => {
    if (!item) {
      return;
    }
    const currentSession = session.current;
    const sequence = ++editorLoadSequence.current;
    const active = () => session.current === currentSession && editorLoadSequence.current === sequence;

    setLoading(true);
    setSaving(false);
    setError(null);
    groupRequestRef.current += 1;
    setActiveSlideIndex(0);
    setTextEditScope("body");
    setProtectedHookPreviewUrl(null);
    setProductAssets([]);
    slideImageBusyRef.current = false;
    setSlideImageUploading(false);
    setSlideImagePreview(null);
    setProductAssetsError(null);
    setHyperHookAssets([]);
    setHyperHookAssetsError(null);
    setHyperHookFolderOpen(false);

    try {
      if (item.format === "reaction") throw new Error("Use the reaction editor for this post.");
      const data = { edit: await readCreativeEdit(ownerId, { assignmentId: item.assignmentId, creativeId: item.creativeId, format: item.format }, "editor") };
      if (!active()) return;

      setEdit(data.edit);
      setContent(data.edit.content);
      setInitialContent(data.edit.content);
      setFolderView("folders");
      setActiveGroupId(null);
      setSourceChoice(toSourceChoice(data.edit));
      setSelectedAsset(null);
    } catch (loadError) {
      if (!active()) return;
      setEdit(null);
      setContent(null);
      setInitialContent(null);
      setError(getErrorMessage(loadError, "Could not open this editor."));
    } finally {
      if (active()) setLoading(false);
    }
  }, [item, ownerId]);

  useEffect(() => {
    if (!latestEditor.current || !renderPending || loading || saving) return;
    let latest = latestEditor.current;
    const currentSession = session.current;
    const controller = new AbortController();
    const stop = pollInForeground({ intervalMs: 1500, immediate: true, poll: async () => {
      const next = await refreshTrendingCarouselEdit(latest,
        () => readCarouselEditStatus(ownerId, latest, controller.signal),
        () => readCreativeEdit(ownerId, latest, "history", controller.signal));
      if (controller.signal.aborted || session.current !== currentSession) return;
      const previous = latest;
      latest = next;
      setEdit(next);
      // Refresh render metadata/output without replacing edits typed while waiting.
      setContent(current => current && JSON.stringify(toPatchPayload(previous, current, undefined)) ===
        JSON.stringify(toPatchPayload(previous, previous.content, undefined)) ? next.content : current);
      setInitialContent(next.content);
      if (next.renderState === "ready") callbacks.current.onSaved(next);
    }});
    return () => { controller.abort(); stop(); };
  // Metadata changes do not restart the in-flight status request.
  }, [edit?.id, edit?.revision, renderPending, loading, saving, ownerId]);

  const loadGroup = useCallback(async (groupId: string, token?: string) => {
    setLoadingGroupId(groupId);
    setAssetsError(null);

    try {
      const idToken = token ?? (await requireToken());
      const response = await fetch(
        `/api/media/groups/${encodeURIComponent(groupId)}/items`,
        {
          cache: "no-store",
          headers: { Authorization: `Bearer ${idToken}` },
        },
      );
      const data = (await response.json().catch(() => null)) as
        | GroupAssetsResponse
        | null;

      if (!response.ok || data?.ok !== true) {
        throw new Error(getApiError(data, "Could not load this group."));
      }

      const videos = data.assets
        .map((entry) => entry.asset)
        .filter(isReadyVideoAsset);
      setGroupAssets((current) => ({ ...current, [groupId]: videos }));
      return videos;
    } finally {
      setLoadingGroupId((current) => (current === groupId ? null : current));
    }
  }, []);

  const loadCreativeAssets = useCallback(async () => {
    if (!item || item.format === "carousel") {
      return;
    }

    setAssetsLoading(true);
    setAssetsError(null);

    try {
      const token = await requireToken();
      const [mediaResponse, groupsResponse] = await Promise.all([
        fetch("/api/media", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch("/api/media/groups?mediaType=video", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      const [mediaData, groupsData] = (await Promise.all([
        mediaResponse.json().catch(() => null),
        groupsResponse.json().catch(() => null),
      ])) as [MediaResponse | null, GroupsResponse | null];

      if (!mediaResponse.ok || mediaData?.ok !== true) {
        throw new Error(
          getApiError(mediaData, "Could not load Creative Assets."),
        );
      }

      if (!groupsResponse.ok || groupsData?.ok !== true) {
        throw new Error(getApiError(groupsData, "Could not load video groups."));
      }

      const videos = mediaData.assets.filter(isReadyVideoAsset);
      setAssets(videos);
      setGroups(groupsData.groups);

      const savedAssetId = edit?.source?.resolvedAssetId;
      const savedAsset = videos.find((asset) => asset.id === savedAssetId);
      if (savedAsset) {
        setSelectedAsset(savedAsset);
      }

      const savedGroupId = edit?.source?.groupId;
      if (savedGroupId) {
        const loaded = await loadGroup(savedGroupId, token);
        const groupedSavedAsset = loaded.find(
          (asset) => asset.id === savedAssetId,
        );
        if (groupedSavedAsset) {
          setSelectedAsset(groupedSavedAsset);
        }
      }
    } catch (assetsLoadError) {
      setAssetsError(
        getErrorMessage(assetsLoadError, "Could not load Creative Assets."),
      );
    } finally {
      setAssetsLoading(false);
    }
  }, [edit, item, loadGroup]);

  const loadCarouselProductAssets = useCallback(async () => {
    if (!item || item.format !== "carousel") {
      return;
    }

    setProductAssetsLoading(true);
    setProductAssetsError(null);

    try {
      const token = await requireToken();
      const response = await fetch(
        `/api/trending/carousel-product-assets?carouselId=${encodeURIComponent(item.creativeId)}`,
        {
          cache: "no-store",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const data = (await response.json().catch(() => null)) as
        | CarouselProductAssetsResponse
        | null;

      if (!response.ok || data?.ok !== true) {
        throw new Error(getApiError(data, "Could not load app screenshots."));
      }

      setProductAssets(data.assets);
    } catch (loadError) {
      setProductAssetsError(
        getErrorMessage(loadError, "Could not load app screenshots."),
      );
    } finally {
      setProductAssetsLoading(false);
    }
  }, [item]);

  const loadCarouselHyperHooks = useCallback(async () => {
    if (!CAROUSEL_EDITOR_HOOK_LIBRARY_VISIBLE || !item || item.format !== "carousel") {
      return;
    }

    setHyperHookAssetsLoading(true);
    setHyperHookAssetsError(null);

    try {
      const token = await requireToken();
      const response = await fetch(`/api/trending/carousel-hyper-hooks?carouselId=${encodeURIComponent(item.creativeId)}`, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await response.json().catch(() => null)) as
        | CarouselHyperHooksResponse
        | null;

      if (!response.ok || data?.ok !== true) {
        throw new Error(getApiError(data, "Could not load the Hook library."));
      }

      setHyperHookAssets(data.assets);
    } catch (loadError) {
      setHyperHookAssetsError(
        getErrorMessage(loadError, "Could not load the Hook library."),
      );
    } finally {
      setHyperHookAssetsLoading(false);
    }
  }, [item]);

  useEffect(() => {
    if (!item) {
      return;
    }

    const timer = window.setTimeout(() => void loadEditor(), 0);
    return () => window.clearTimeout(timer);
  }, [item, loadEditor]);

  useEffect(() => {
    if (!edit || edit.format === "carousel") {
      return;
    }

    const timer = window.setTimeout(() => void loadCreativeAssets(), 0);
    return () => window.clearTimeout(timer);
  }, [edit, loadCreativeAssets]);

  useEffect(() => {
    if (!edit || edit.format !== "carousel") {
      return;
    }

    const timer = window.setTimeout(
      () => void loadCarouselProductAssets(),
      0,
    );
    return () => window.clearTimeout(timer);
  }, [edit, loadCarouselProductAssets]);

  useEffect(() => {
    if (!edit || edit.format !== "carousel") {
      return;
    }

    const timer = window.setTimeout(() => void loadCarouselHyperHooks(), 0);
    return () => window.clearTimeout(timer);
  }, [edit, loadCarouselHyperHooks]);

  useEffect(() => {
    if (!item || item.format !== "hook_video" || edit?.source) {
      return;
    }

    const controller = new AbortController();
    const hookItem = item;

    async function loadProtectedPreview() {
      try {
        const token = await requireToken();
        const response = await fetch(hookItem.creative.previewSessionEndpoint, {
          body: JSON.stringify({
            influencerId: hookItem.creative.influencerId,
            sourceKind: hookItem.creative.sourceKind,
          }),
          cache: "no-store",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          method: "POST",
          signal: controller.signal,
        });
        const data = (await response.json().catch(() => null)) as
          | { ok: true; previewUrl: string }
          | { ok?: false }
          | null;

        if (response.ok && data?.ok === true && !controller.signal.aborted) {
          setProtectedHookPreviewUrl(
            `${data.previewUrl}?session=${Date.now()}`,
          );
        }
      } catch {
        if (!controller.signal.aborted) {
          setProtectedHookPreviewUrl(null);
        }
      }
    }

    void loadProtectedPreview();
    return () => controller.abort();
  }, [edit?.source, item]);

  const sourcePreview = selectedAsset
    ? {
        thumbnailUrl: selectedAsset.thumbnailUrl,
        title: selectedAsset.title,
        url: selectedAsset.url,
      }
    : edit?.source
      ? {
          thumbnailUrl: edit.source.resolvedThumbnailUrl,
          title: edit.source.resolvedAssetTitle,
          url: edit.source.resolvedAssetUrl,
        }
      : null;
  const visibleAssets = activeGroupId
    ? groupAssets[activeGroupId] ?? []
    : assets;
  const activeGroup =
    groups.find((group) => group.id === activeGroupId) ?? null;

  async function openGroup(groupId: string) {
    const requestId = groupRequestRef.current + 1;
    groupRequestRef.current = requestId;
    setFolderView("group");
    setActiveGroupId(groupId);

    try {
      const loaded = await loadGroup(groupId);
      if (groupRequestRef.current !== requestId) {
        return;
      }
      const currentGroupAssetId =
        sourceChoice?.selectionKind === "group" &&
        sourceChoice.groupId === groupId
          ? sourceChoice.resolvedAssetId
          : null;
      const nextAsset =
        loaded.find((asset) => asset.id === currentGroupAssetId) ??
        loaded[0] ??
        null;

      setSelectedAsset(nextAsset);
    } catch (groupError) {
      if (groupRequestRef.current === requestId) {
        setAssetsError(
          getErrorMessage(groupError, "Could not load this group."),
        );
      }
    }
  }

  function openCreativeAssets() {
    groupRequestRef.current += 1;
    setFolderView("creative-assets");
    setActiveGroupId(null);
    setSelectedAsset((current) => {
      if (!current) return assets[0] ?? null;
      return assets.find((asset) => asset.id === current.id) ?? assets[0] ?? null;
    });
  }

  function showFolders() {
    groupRequestRef.current += 1;
    setFolderView("folders");
  }

  function chooseAsset(asset: MediaAsset) {
    setSelectedAsset(asset);
    setSourceChoice(selectExactVideo(asset.id));
  }

  function previewAsset(asset: MediaAsset) {
    setSelectedAsset(asset);
    setSourceChoice((current) => {
      if (
        !activeGroupId ||
        current?.selectionKind !== "group" ||
        current.groupId !== activeGroupId
      ) {
        return current;
      }

      return updateSourceChoiceForPreview(current, activeGroupId, asset.id);
    });
  }

  function chooseLibrary() {
    if (!activeGroupId || !selectedAsset) {
      return;
    }

    setSourceChoice(selectEntireLibrary(activeGroupId, selectedAsset.id));
  }

  function assignHyperHookAsset(asset: CarouselHyperHookAsset) {
    if (!content || content.format !== "carousel" || !content.slides[0]) {
      return;
    }

    setHyperHookAssetsError(null);
    setActiveSlideIndex(0);
    setContent({
      ...content,
      slides: content.slides.map((slide, index) =>
        index === 0
          ? {
              ...slide,
              backgroundAssetId: asset.id,
              backgroundUrl: asset.url,
              backgroundCrop: undefined,
              visualRole: "hook",
            }
          : slide,
      ),
    });
  }

  function restoreCarouselHookBackground() {
    if (!content || content.format !== "carousel" || !content.slides[0]) {
      return;
    }

    setActiveSlideIndex(0);
    setContent({
      ...content,
      slides: content.slides.map((slide, index) =>
        index === 0 ? restoreOriginalCarouselBackground(slide) : slide,
      ),
    });
  }

  async function uploadProductAsset(file: File) {
    if (!item || item.format !== "carousel" || productAssetsUploading) {
      return;
    }

    setProductAssetsUploading(true);
    setProductAssetsError(null);
    let pendingAssetId: string | null = null;
    let uploadCompleted = false;

    try {
      const token = await requireToken();
      const endpoint = "/api/trending/carousel-product-assets";
      const prepareResponse = await fetch(endpoint, {
        body: JSON.stringify({
          carouselId: item.creativeId,
          contentType: file.type,
          fileName: file.name,
          fileSize: file.size,
        }),
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        method: "POST",
      });
      const prepared = (await prepareResponse.json().catch(() => null)) as
        | CarouselProductAssetUploadResponse
        | null;

      if (!prepareResponse.ok || prepared?.ok !== true) {
        throw new Error(
          getApiError(prepared, "Could not prepare this app screenshot."),
        );
      }

      pendingAssetId = prepared.assetId;
      const uploadResponse = await fetch(prepared.uploadUrl, {
        body: file,
        headers: prepared.requiredHeaders,
        method: "PUT",
      });

      if (!uploadResponse.ok) {
        throw new Error("The app screenshot could not be uploaded.");
      }

      uploadCompleted = true;
      const completeResponse = await fetch(endpoint, {
        body: JSON.stringify({
          assetId: prepared.assetId,
          carouselId: item.creativeId,
          storageKey: prepared.storageKey,
        }),
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        method: "PATCH",
      });
      const completed = (await completeResponse.json().catch(() => null)) as
        | CarouselProductAssetCompleteResponse
        | null;

      if (!completeResponse.ok || completed?.ok !== true) {
        throw new Error(
          getApiError(completed, "Could not verify this app screenshot."),
        );
      }

      setProductAssets((current) => [
        completed.asset,
        ...current.filter((asset) => asset.id !== completed.asset.id),
      ]);
    } catch (uploadError) {
      if (pendingAssetId && !uploadCompleted) {
        const token = await getCurrentUserIdToken().catch(() => null);
        if (token) {
          await fetch("/api/trending/carousel-product-assets", {
            body: JSON.stringify({
              assetId: pendingAssetId,
              carouselId: item.creativeId,
            }),
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            method: "DELETE",
          }).catch(() => undefined);
        }
      }
      setProductAssetsError(
        getErrorMessage(uploadError, "Could not upload this app screenshot."),
      );
    } finally {
      setProductAssetsUploading(false);
      if (productAssetInputRef.current) {
        productAssetInputRef.current.value = "";
      }
    }
  }

  function assignProductAsset(asset: CarouselProductAsset) {
    if (!content || content.format !== "carousel") {
      return;
    }

    const activeSlide = content.slides[activeSlideIndex];
    if (
      !activeSlide ||
      !getProductAssetEligibleSlideIndexes(content).includes(activeSlideIndex)
    ) {
      setProductAssetsError(
        "Choose an eligible Structure 2 product slide before using a screenshot.",
      );
      return;
    }

    setProductAssetsError(null);
    setContent({
      ...content,
      slides: content.slides.map((slide, index) => {
        if (index === activeSlideIndex) {
          return {
            ...slide,
            backgroundAssetId: asset.id,
            backgroundUrl: asset.url,
            backgroundCrop: undefined,
            visualRole: "product_asset",
          };
        }

        return slide.visualRole === "product_asset" &&
          slide.backgroundAssetId !== slide.originalBackgroundAssetId
          ? restoreOriginalCarouselBackground(slide)
          : slide;
      }),
    });
  }

  function restoreActiveCarouselBackground() {
    if (!content || content.format !== "carousel") {
      return;
    }

    setContent({
      ...content,
      slides: content.slides.map((slide, index) =>
        index === activeSlideIndex
          ? restoreOriginalCarouselBackground(slide)
          : slide,
      ),
    });
  }

  async function removeProductAsset(assetId: string) {
    if (!item || item.format !== "carousel") return;

    setProductAssetsError(null);
    try {
      const token = await requireToken();
      const response = await fetch("/api/trending/carousel-product-assets", {
        body: JSON.stringify({ assetId, carouselId: item.creativeId }),
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        method: "DELETE",
      });
      const data = (await response.json().catch(() => null)) as
        | { error?: string; ok?: boolean }
        | null;

      if (!response.ok || data?.ok !== true) {
        throw new Error(getApiError(data, "Could not remove app screenshot."));
      }

      setProductAssets((current) =>
        current.filter((asset) => asset.id !== assetId),
      );
      setContent((current) =>
        current?.format === "carousel"
          ? {
              ...current,
              slides: current.slides.map((slide) =>
                slide.backgroundAssetId === assetId
                  ? restoreOriginalCarouselBackground(slide)
                  : slide,
              ),
            }
          : current,
      );
    } catch (removeError) {
      setProductAssetsError(
        getErrorMessage(removeError, "Could not remove app screenshot."),
      );
    }
  }

  async function saveEdit() {
    if (!item || !content || !edit || saving || renderPending ||
      (carouselUnchanged && edit.id && edit.renderState === "ready") || slideImageBusyRef.current || productAssetsUploading) {
      return;
    }

    if (
      activeGroupId &&
      sourceChoice?.selectionKind === "group" &&
      sourceChoice.groupId === activeGroupId &&
      loadingGroupId !== activeGroupId &&
      visibleAssets.length === 0
    ) {
      setError("Choose a library that contains at least one ready video.");
      return;
    }

    const validationMessage = validateContent(content);
    if (validationMessage) {
      setError(validationMessage);
      return;
    }

    setSaving(true);
    setError(null);
    const currentSession = session.current;

    try {
      const data = { edit: await submitCreativeEdit(ownerId, edit, toPatchPayload(edit, content, sourceChoice),
        recovered => recovered.format === "carousel" && recovered.assignmentId === edit.assignmentId &&
          recovered.creativeId === edit.creativeId && recovered.revision === edit.revision + 1 &&
          ["queued", "rendering", "ready"].includes(recovered.renderState) &&
          JSON.stringify(toPatchPayload(edit, recovered.content, undefined)) === JSON.stringify(toPatchPayload(edit, content, undefined))) };
      if (session.current !== currentSession) return;

      setEdit(data.edit);
      setContent(data.edit.content);
      onSaved(data.edit);
      onClose();
    } catch (saveError) {
      if (session.current === currentSession) setError(getErrorMessage(saveError, "Could not save this edit."));
    } finally {
      if (session.current === currentSession) setSaving(false);
    }
  }

  const formatLabel = item
    ? item.format === "carousel"
      ? "Carousel"
      : item.format === "hook_video"
        ? "Hook video"
        : "Text on screen"
    : "Creative";

  return (
    <Dialog
      open={Boolean(item)}
      onOpenChange={(open) => {
        if (!open && !saving && !slideImageBusyRef.current) {
          onClose();
        }
      }}
    >
      <DialogContent
        showCloseButton={!saving && !slideImageUploading}
        className={`grid max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-5xl ${TRENDING_BUTTON_SURFACE_CLASS}`}
      >
        <DialogHeader className="border-b border-border bg-card px-5 py-4 pr-14 sm:px-6">
          <div className="flex items-center gap-2">
            <Badge variant="secondary">{formatLabel}</Badge>
            <span className="text-xs font-medium text-muted-foreground">
              Edit text and drag it directly on the preview
            </span>
          </div>
          <DialogTitle>Edit creative</DialogTitle>
          <DialogDescription>
            {item?.format === "carousel"
              ? "Edit text, choose backgrounds from your library, upload slide images, or choose app screenshots."
              : "Edit your text and choose a Creative Assets video."}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0">
          {loading ? (
            <EditorLoading />
          ) : error && !content ? (
            <EditorLoadError message={error} onRetry={loadEditor} />
          ) : content && item ? (
            <div className="grid min-h-[590px] gap-0 lg:grid-cols-[minmax(300px,0.82fr)_minmax(0,1.18fr)]">
              <div className="border-b border-border bg-muted/25 p-5 lg:border-b-0 lg:border-r sm:p-6">
                <div className={content.format === "carousel" ? "lg:sticky lg:top-6" : undefined}>
                <EditorPreview
                  content={content}
                  edit={edit}
                  fallbackHookPreviewUrl={protectedHookPreviewUrl}
                  initialContent={initialContent}
                  item={item}
                  sourcePreview={sourcePreview}
                  activeSlideIndex={activeSlideIndex}
                  slideImagePreview={slideImagePreview}
                  textEditScope={textEditScope}
                  onContentChange={next => { if (!saving && !slideImageBusyRef.current) setContent(next); }}
                />
                <div className="mt-4 flex items-center justify-center gap-2 text-xs font-medium text-muted-foreground">
                  <Move className="size-3.5" aria-hidden="true" />
                  Press the text and drag it anywhere in the frame.
                </div>
                </div>
              </div>

              <div className="min-w-0 p-5 sm:p-6">
                <fieldset disabled={saving || slideImageUploading} className="contents"><EditorFields
                  activeSlideIndex={activeSlideIndex}
                  content={content}
                  textEditScope={textEditScope}
                  onTextEditScopeChange={setTextEditScope}
                  onActiveSlideIndexChange={setActiveSlideIndex}
                  onContentChange={setContent}
                /></fieldset>

                {content.format === "carousel" ? (
                  <>
                    {content.slides[activeSlideIndex] ? <CarouselSlideImageSection
                      key={item.assignmentId}
                      slide={content.slides[activeSlideIndex]}
                      slides={content.slides}
                      renderLibrarySlidePreview={(slideId, asset) => {
                        const previewContent = applyCarouselSlideImage(content, slideId, asset);
                        return previewContent ? <EditorPreview content={previewContent} edit={null} initialContent={null} item={item} sourcePreview={null} fallbackHookPreviewUrl={null} activeSlideIndex={content.slides.findIndex(slide => slide.slideId === slideId)} onContentChange={() => {}} /> : null;
                      }}
                      disabled={saving || productAssetsUploading}
                      onBusyChange={(busy) => { slideImageBusyRef.current = busy; setSlideImageUploading(busy); }}
                      onPreviewChange={setSlideImagePreview}
                      onUploaded={(slideId, asset) => setContent(current => applyCarouselSlideImage(current, slideId, asset))}
                      onLibraryApply={choice => setContent(current => {
                        const assets = new Map(choice.assets.map(asset => [asset.id, asset]));
                        return choice.assignments.reduce((next, assignment) => {
                          const asset = assets.get(assignment.assetId);
                          return asset ? applyCarouselSlideImage(next, assignment.slideId, asset) : next;
                        }, current);
                      })}
                      onRestore={(slideId) => setContent(current => current?.format === "carousel" ? {
                        ...current, slides: current.slides.map(slide => slide.slideId === slideId ? restoreOriginalCarouselBackground(slide) : slide),
                      } : current)}
                    /> : null}
                    <fieldset disabled={saving || slideImageUploading} className="contents">
                    {CAROUSEL_EDITOR_HOOK_LIBRARY_VISIBLE ? <HyperHookLibrarySection
                      assets={hyperHookAssets}
                      content={content}
                      error={hyperHookAssetsError}
                      folderOpen={hyperHookFolderOpen}
                      loading={hyperHookAssetsLoading}
                      onAssign={assignHyperHookAsset}
                      onBack={() => setHyperHookFolderOpen(false)}
                      onOpen={() => setHyperHookFolderOpen(true)}
                      onRestore={restoreCarouselHookBackground}
                      onRetry={() => void loadCarouselHyperHooks()}
                    /> : null}
                    <AppScreenshotsSection
                      activeSlideIndex={activeSlideIndex}
                      assets={productAssets}
                      content={content}
                      error={productAssetsError}
                      loading={productAssetsLoading}
                      uploading={productAssetsUploading}
                      onActiveSlideIndexChange={setActiveSlideIndex}
                      onAssign={assignProductAsset}
                      onRemove={(assetId) => void removeProductAsset(assetId)}
                      onRestore={restoreActiveCarouselBackground}
                      onRetry={() => void loadCarouselProductAssets()}
                      onUpload={() => productAssetInputRef.current?.click()}
                    />
                    <input
                      ref={productAssetInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      aria-label="Upload app screenshot"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void uploadProductAsset(file);
                      }}
                    />
                    </fieldset>
                  </>
                ) : (
                  <CreativeAssetsSection
                    activeGroup={activeGroup}
                    activeGroupId={activeGroupId}
                    assets={assets}
                    error={assetsError}
                    groups={groups}
                    folderView={folderView}
                    content={content}
                    loading={assetsLoading}
                    loadingGroupId={loadingGroupId}
                    sourceChoice={sourceChoice}
                    selectedAssetId={
                      selectedAsset?.id ?? edit?.source?.resolvedAssetId ?? null
                    }
                    visibleAssets={visibleAssets}
                    onAssetPreview={previewAsset}
                    onBackToFolders={showFolders}
                    onCreativeAssetsOpen={openCreativeAssets}
                    onGroupOpen={(groupId) => void openGroup(groupId)}
                    onRetry={() => void loadCreativeAssets()}
                    onUseAsset={chooseAsset}
                    onUseLibrary={chooseLibrary}
                  />
                )}

                {error ? (
                  <FieldError className="mt-5">{error}</FieldError>
                ) : null}
              </div>
            </div>
          ) : null}
        </ScrollArea>

        <DialogFooter className="m-0 shrink-0 rounded-none bg-card px-5 py-4 sm:px-6">
          {renderPending ? <p role="status" className="mr-auto text-sm text-muted-foreground">
            {edit?.refreshError ? "Could not check progress. Retrying automatically." : "Edits saved. Your slides are rendering in the background. You can leave this screen."}
          </p> : null}
          <Button
            type="button"
            variant="outline"
            className={TRENDING_ACTION_BUTTON_CLASS}
            disabled={saving || slideImageUploading}
            onClick={onClose}
          >
            {renderPending ? "Close" : "Cancel"}
          </Button>
          <Button
            type="button"
            className={TRENDING_ACTION_BUTTON_CLASS}
            aria-label="Confirm and save creative edit"
            disabled={
              !content ||
              loading ||
              saving ||
              renderPending ||
              Boolean(carouselUnchanged && edit?.id && edit.renderState === "ready") ||
              productAssetsUploading ||
              slideImageUploading ||
              Boolean(loadingGroupId)
            }
            onClick={() => void saveEdit()}
          >
            {saving || renderPending ? (
              <Spinner
                data-icon="inline-start"
                
              />
            ) : (
              <Check data-icon="inline-start" />
            )}
            {saving ? "Saving…" : renderPending ? "Rendering…" : carouselUnchanged && edit?.id && edit.renderState === "ready" ? "Edits saved" : "Save edit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EditorPreview({
  activeSlideIndex,
  content,
  edit,
  fallbackHookPreviewUrl,
  initialContent,
  item,
  onContentChange,
  sourcePreview,
  slideImagePreview = null,
  textEditScope = "slide",
}: {
  activeSlideIndex: number;
  content: TrendingCreativeEditContent;
  edit: TrendingCreativeEditRecord | null;
  fallbackHookPreviewUrl: string | null;
  initialContent: TrendingCreativeEditContent | null;
  item: TrendingFeedItem;
  onContentChange: (content: TrendingCreativeEditContent) => void;
  slideImagePreview?: CarouselSlideImagePreview | null;
  textEditScope?: CarouselTextEditScope;
  sourcePreview: {
    thumbnailUrl: string | null;
    title: string;
    url: string;
  } | null;
}) {
  if (content.format === "carousel" && item.format === "carousel") {
    const confirmedSlide =
      content.slides[
        Math.min(activeSlideIndex, Math.max(content.slides.length - 1, 0))
      ];

    if (!confirmedSlide) {
      return null;
    }
    const previewPending = slideImagePreview?.slideId === confirmedSlide.slideId;
    const slide = previewPending ? { ...confirmedSlide, backgroundUrl: slideImagePreview.url,
      backgroundCrop: "centre" as const, visualRole: confirmedSlide.originalVisualRole } : confirmedSlide;

    const initialSlide =
      initialContent?.format === "carousel"
        ? initialContent.slides.find((entry) => entry.slideId === slide.slideId) ??
          null
        : null;
    const exactRenderedUrl = getExactCarouselPreviewUrl({
      edit,
      initialSlide,
      slideNumber: slide.slideNumber,
    });
    const showExactRender = Boolean(
      exactRenderedUrl &&
        !previewPending &&
        initialSlide &&
        !hasCarouselSlidePreviewChanged(initialSlide, slide),
    );
    const isCover = slide.slideNumber === 1;
    const isStructure2 = slide.structureId === "structure_2";
    const structure2Layout = isStructure2
      ? createStructure2EditorLayout(slide)
      : null;
    const manualLayout = slide.textStyle ? createCarouselManualLayout(slide) : null;
    const movementLayout = createCarouselManualLayout({ ...slide, textStyle: { ...resolveCarouselManualTextStyle(slide), canvasEdgePlacement: true } });
    const previewPosition = manualLayout?.position ?? structure2Layout?.storyPosition ?? slide.textPosition;
    const supportingText = slide.subtext;
    const hasHeading = isStructure2
      ? Boolean(slide.headline.trim() && supportingText)
      : slide.hasHeading ?? Boolean(supportingText && slide.headline.trim());

    return (
      <div
        data-carousel-editor-preview={
          showExactRender ? "exact-render" : "live-render"
        }
        className={cn(
          "relative mx-auto w-full max-w-[340px] overflow-hidden rounded-xl border border-border bg-foreground-strong [container-type:inline-size]",
          carouselInter.variable,
          slide.renderFormat === "1:1" ? "aspect-square" : "aspect-[4/5]",
        )}
      >
        {previewPending ? <Badge className="absolute right-2 top-2 z-20" role="status">Uploading image…</Badge> : null}
        {showExactRender ? (
          // The immutable rendered asset is the source of truth until a field changes.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={exactRenderedUrl!}
            alt={`Slide ${slide.slideNumber} rendered preview`}
            draggable={false}
            className="absolute inset-0 size-full object-contain"
          />
        ) : (
          <CarouselEditorBackground slide={slide} />
        )}
        <CarouselDraggableOverlay
          ariaLabel={`Move text for slide ${slide.slideNumber}`}
          key={slide.slideId}
          enabled={!showExactRender}
          format={slide.renderFormat}
          structureId={slide.structureId}
          bounds={movementLayout.bounds}
          layoutFits={movementLayout.fits}
          position={previewPosition}
          onPositionChange={(textPosition) =>
            onContentChange(applyCarouselBodyTextEdit(content, { ...confirmedSlide, textPosition: {
              x: Math.abs(textPosition.x - movementLayout.bounds.minX) < .00001 ? 0 : Math.abs(textPosition.x - movementLayout.bounds.maxX) < .00001 ? 1 : textPosition.x,
              y: Math.abs(textPosition.y - movementLayout.bounds.minY) < .00001 ? 0 : Math.abs(textPosition.y - movementLayout.bounds.maxY) < .00001 ? 1 : textPosition.y,
            },
              textStyle: { ...resolveCarouselManualTextStyle(confirmedSlide), canvasEdgePlacement: true },
            }, textEditScope))
          }
        >
          {showExactRender ? (
            <span
              aria-hidden="true"
              className="block h-[28cqw] w-[82cqw] opacity-0"
            >
              {slide.headline}
            </span>
          ) : manualLayout ? <CarouselManualText slide={slide} /> : isCover ? (
            <CarouselCoverText primaryText={slide.headline.trim() || supportingText} fontSize={getCarouselEditHookFontSize(slide)} />
          ) : (
            <div className="w-[82cqw] text-center">
              {slide.headline.trim() && hasHeading ? (
                <CarouselOutlinedText kind="headline" text={slide.headline} />
              ) : null}
              {getCarouselBodyBlocks(supportingText || (!hasHeading ? slide.headline : "")).map((text, index) => (
                <CarouselOutlinedText key={index} kind={hasHeading ? "body" : "statement"} text={text} />
              ))}
              {slide.ctaText.trim() ? <CarouselOutlinedText kind={hasHeading ? "body" : "statement"} text={slide.ctaText} /> : null}
            </div>
          )}
        </CarouselDraggableOverlay>
      </div>
    );
  }

  if (content.format === "hook_video" && item.format === "hook_video") {
    const previewUrl = sourcePreview?.url ?? fallbackHookPreviewUrl;
    const hookLayout = getHookEditorLayout(content);

    return (
      <VerticalVideoPreview
        posterUrl={sourcePreview?.thumbnailUrl ?? item.creative.thumbnailUrl}
        title={sourcePreview?.title ?? item.creative.title}
        url={previewUrl}
      >
        <DraggableOverlay
          ariaLabel="Move Hook video text"
          bounds={hookLayout?.positionBounds}
          position={content.position}
          onPositionChange={(position) =>
            onContentChange({ ...content, position })
          }
        >
          <HookOverlayText content={content} layout={hookLayout} />
        </DraggableOverlay>
      </VerticalVideoPreview>
    );
  }

  if (content.format === "wall_text" && item.format === "wall_text") {
    const box = content.layout.textBox;
    const useSharedPng = process.env.NEXT_PUBLIC_WALL_TEXT_SHARED_PNG === "true" && Boolean(content.content.finalLayout);

    return (
      <VerticalVideoPreview
        posterUrl={sourcePreview?.thumbnailUrl ?? item.creative.thumbnailUrl}
        title={sourcePreview?.title ?? item.creative.title}
        url={sourcePreview?.url ?? item.creative.previewUrl}
      >
        {useSharedPng ? <WallTextSavedImage
          assignmentId={item.assignmentId} creativeId={item.creativeId} revision={edit?.revision ?? 0}
          text={content.content.fullText}
          draft={JSON.stringify(content) === JSON.stringify(initialContent) ? undefined : {
            fullText: content.content.fullText, textColor: content.textColor, textBox: box,
          }}
        /> : null}
        <WallTextEditOverlay
          layout={content.layout}
          onBoxChange={(textBox) => onContentChange(updateWallTextEditBox(content, textBox))}
        >
          {useSharedPng ? (
            <div aria-label="Drag to move text" style={{ width: `${box.width * 100}cqw`, height: `${box.height * 100 * 16 / 9}cqw` }} />
          ) : <WallTextOverlayText content={content} />}
        </WallTextEditOverlay>
      </VerticalVideoPreview>
    );
  }

  return null;
}

const STRUCTURE_2_RENDER_WIDTH = 1080;
const STRUCTURE_2_SAFE_X = 72;
const STRUCTURE_2_SAFE_TOP = 84;
const STRUCTURE_2_SAFE_BOTTOM = 92;
const STRUCTURE_2_DIRECT_TEXT_SIDE_BUFFER = 34;
const CAROUSEL_FIXED_EDITOR_FONT_SIZE = CAROUSEL_BODY_FONT_SIZE;

type Structure2EditorTextLayout = {
  blockHeight: number;
  fontSize: number;
  lineHeight: number;
  lines: string[];
  maximumLineWidth: number;
};

type Structure2EditorBounds = {
  height: number;
  width: number;
  x: number;
  y: number;
};

type Structure2EditorLayout = {
  story: Structure2EditorTextLayout;
  storyBounds: Structure2EditorBounds;
  storyPosition: NormalizedTextPosition;
  treatment: "outlined_overlay" | "overlay" | "pill";
};

function getExactCarouselPreviewUrl({
  edit,
  initialSlide,
  slideNumber,
}: {
  edit: TrendingCreativeEditRecord | null;
  initialSlide: TrendingCarouselEditSlide | null;
  slideNumber: number;
}) {
  if (!initialSlide) return null;

  if ((edit?.revision ?? 0) === 0) {
    return initialSlide.renderedUrl || null;
  }

  return (
    edit?.renderOutput?.slides.find(
      (slide) => slide.slideNumber === slideNumber,
    )?.renderedUrl ?? null
  );
}

function hasCarouselSlidePreviewChanged(
  initial: TrendingCarouselEditSlide,
  current: TrendingCarouselEditSlide,
) {
  return (
    initial.backgroundAssetId !== current.backgroundAssetId ||
    initial.backgroundUrl !== current.backgroundUrl ||
    initial.ctaText !== current.ctaText ||
    initial.headline !== current.headline ||
    initial.subtext !== current.subtext ||
    JSON.stringify(initial.textStyle ?? null) !== JSON.stringify(current.textStyle ?? null) ||
    initial.textPosition.x !== current.textPosition.x ||
    initial.textPosition.y !== current.textPosition.y ||
    initial.visualRole !== current.visualRole
  );
}

function CarouselEditorBackground({
  slide,
}: {
  slide: TrendingCarouselEditSlide;
}) {
  if (slide.structureId === "structure_1") {
    return (
      // Structure 1 composes its heading-only white SVG background over this image.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={slide.backgroundUrl || slide.renderedUrl}
        alt=""
        draggable={false}
        className="absolute inset-0 size-full object-cover"
      />
    );
  }

  return (
    // App screenshots use the same full-frame centre crop as the saved render.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={slide.backgroundUrl || slide.renderedUrl}
      alt=""
      draggable={false}
      className="absolute inset-0 size-full object-cover"
    />
  );
}


function createStructure2EditorLayout(
  slide: TrendingCarouselEditSlide,
): Structure2EditorLayout {
  const height = getStructure2RenderHeight(slide.renderFormat);
  const isCover = slide.slideNumber === 1;
  const maximumTextWidth = STRUCTURE_2_RENDER_WIDTH - STRUCTURE_2_SAFE_X * 2;
  const treatment = "overlay" as const;
  const story = fitStructure2EditorText({
    fontSize: isCover ? getCarouselEditHookFontSize(slide) : CAROUSEL_FIXED_EDITOR_FONT_SIZE,
    maximumLines: isCover ? 4 : 10,
    maximumWidth:
      maximumTextWidth - STRUCTURE_2_DIRECT_TEXT_SIDE_BUFFER * 2,
    value:
      (isCover
        ? slide.headline || slide.subtext
        : slide.subtext
          ? `${slide.headline} ${slide.subtext}`
          : slide.headline) || "Add a headline",
  });
  const storyWidth = story.maximumLineWidth;
  const storyHeight = story.blockHeight;
  const storyTop = resolveStructure2StoryTop({
    blockHeight: storyHeight,
    height,
    maximumBottom: height - STRUCTURE_2_SAFE_BOTTOM,
    position: getStructure2TextPosition(slide.textPosition.y),
  });
  const storyBounds = {
    height: storyHeight,
    width: storyWidth,
    x: Math.round((STRUCTURE_2_RENDER_WIDTH - storyWidth) / 2),
    y: storyTop,
  };

  return {
    story,
    storyBounds,
    storyPosition: {
      x: 0.5,
      y: (storyTop + storyHeight / 2) / height,
    },
    treatment,
  };
}

function fitStructure2EditorText(params: {
  fontSize?: number;
  maximumLines: number;
  maximumWidth: number;
  value: string;
}): Structure2EditorTextLayout {
  const value = params.value.trim().replace(/\s+/gu, " ");
  const fontSize = params.fontSize ?? CAROUSEL_FIXED_EDITOR_FONT_SIZE;
  const lines = wrapStructure2EditorWords(
    value || "Add a headline",
    params.maximumWidth,
    fontSize,
  );
  const lineHeight = Math.round(fontSize * 1.16);
  return {
    blockHeight: lineHeight * lines.length,
    fontSize,
    lineHeight,
    lines,
    maximumLineWidth: Math.ceil(
      Math.max(
        ...lines.map((line) =>
          estimateStructure2EditorTextWidth(line, fontSize),
        ),
      ),
    ),
  };
}

function wrapStructure2EditorWords(
  value: string,
  maximumWidth: number,
  fontSize: number,
) {
  const words = value.split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (
      current &&
      estimateStructure2EditorTextWidth(candidate, fontSize) > maximumWidth
    ) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current) lines.push(current);
  return lines;
}

function estimateStructure2EditorTextWidth(value: string, fontSize: number) {
  return Array.from(value).reduce((width, character) => {
    if (character === " ") return width + fontSize * 0.29;
    if (/[A-Z0-9]/u.test(character)) return width + fontSize * 0.61;
    if (/[il.,'|:;]/u.test(character)) return width + fontSize * 0.27;
    if (/[mwMW@%]/u.test(character)) return width + fontSize * 0.8;
    return width + fontSize * 0.52;
  }, 0);
}

function getStructure2TextPosition(y: number) {
  return y < 0.42 ? "upper" : y > 0.58 ? "lower" : "center";
}

function getStructure2RenderHeight(format: TrendingCarouselEditSlide["renderFormat"]) {
  return format === "1:1" ? 1080 : 1350;
}

function resolveStructure2StoryTop(params: {
  blockHeight: number;
  height: number;
  maximumBottom: number;
  position: ReturnType<typeof getStructure2TextPosition>;
}) {
  const availableBottom = Math.max(
    STRUCTURE_2_SAFE_TOP + params.blockHeight,
    params.maximumBottom,
  );
  const preferred =
    params.position === "upper"
      ? STRUCTURE_2_SAFE_TOP + 40
      : params.position === "center"
        ? Math.round((params.height - params.blockHeight) / 2)
        : availableBottom - params.blockHeight;

  return Math.max(
    STRUCTURE_2_SAFE_TOP,
    Math.min(preferred, availableBottom - params.blockHeight),
  );
}

function CarouselOutlinedText({
  kind,
  text,
}: {
  kind: "body" | "headline" | "statement";
  text: string;
}) {
  return (
    <p
      className={cn(
        "mx-auto max-w-[78cqw] text-center",
        kind === "headline"
          ? "leading-[1.04]"
          : "leading-[1.16] text-white",
      )}
      style={{
        fontFamily: 'var(--font-carousel-inter), Inter, Arial, sans-serif',
        fontWeight: kind === "headline" ? CAROUSEL_HEADING_FONT_WEIGHT : kind === "statement" ? CAROUSEL_STATEMENT_FONT_WEIGHT : CAROUSEL_BODY_FONT_WEIGHT,
        fontSize: `${(kind === "headline" ? CAROUSEL_HEADING_FONT_SIZE : CAROUSEL_BODY_FONT_SIZE) / 10.8}cqw`,
        marginTop: kind !== "headline" ? `${CAROUSEL_TEXT_BLOCK_GAP / 10.8}cqw` : undefined,
        whiteSpace: "pre-line",
        letterSpacing: 0,
        ...(kind !== "headline"
          ? {
              paintOrder: "stroke fill",
              WebkitTextStroke: `${CAROUSEL_TEXT_OUTLINE_WIDTH / 10.8}cqw rgba(0, 0, 0, 0.72)`,
            }
          : {}),
      }}
    >
      {kind === "headline" ? (
        <span className="box-decoration-clone rounded-[1.8cqw] bg-white px-[2.2cqw] py-[0.7cqw] text-[#111316]">
          {text}
        </span>
      ) : (
        text
      )}
    </p>
  );
}

function CarouselCoverText({
  primaryText,
  fontSize = CAROUSEL_HOOK_FONT_SIZE,
}: {
  primaryText: string;
  fontSize?: number;
}) {
  return (
    <div className="mx-auto w-[78cqw] text-center">
      <p
        className="text-white"
        style={{
          fontFamily: 'var(--font-carousel-inter), Inter, Arial, sans-serif',
          fontWeight: CAROUSEL_COVER_FONT_WEIGHT,
          lineHeight: CAROUSEL_HOOK_LINE_HEIGHT,
          paintOrder: "stroke fill",
          WebkitTextStroke: `${CAROUSEL_TEXT_OUTLINE_WIDTH / 10.8}cqw rgba(0, 0, 0, 0.72)`,
          fontSize: `${fontSize / 10.8}cqw`,
          whiteSpace: "pre-line",
          letterSpacing: 0,
        }}
      >
        {primaryText}
      </p>
    </div>
  );
}

function getHookEditorLayout(
  content: TrendingHookEditContent,
): HookTextLayout | null {
  try {
    return createHookTextLayout(content.hookText, {
      enforceMaximum: false,
      enforceMinimum: false,
      fontSize: content.fontSize,
      layoutVersion: content.layoutVersion,
      lines: content.lines,
    });
  } catch {
    return null;
  }
}

function HookOverlayText({
  content,
  layout,
}: {
  content: TrendingHookEditContent;
  layout: HookTextLayout | null;
}) {
  if (!layout) {
    return null;
  }

  return (
    <p
      className="text-center tracking-normal"
      style={{
        color: content.textColor,
        fontFamily: HOOK_TEXT_BROWSER_FONT_FAMILY,
        fontSize: `${layout.fontSize / 10.8}cqw`,
        fontWeight: HOOK_TEXT_FONT_WEIGHT,
        lineHeight: 1,
        paintOrder: "stroke fill",
        WebkitTextStroke: `${HOOK_TEXT_OUTLINE_WIDTH / 10.8}cqw ${HOOK_TEXT_OUTLINE_COLOR}`,
        width: `${layout.containerWidth / 10.8}cqw`,
      }}
    >
      {layout.lines.map((line, index) => (
        <span
          key={`${index}:${line}`}
          className="block whitespace-nowrap"
          style={
            index > 0
              ? {
                  marginTop: `${layout.lineSpacing / 10.8}cqw`,
                }
              : undefined
          }
        >
          {line}
        </span>
      ))}
    </p>
  );
}

function WallTextOverlayText({
  content,
}: {
  content: TrendingWallTextEditContent;
}) {
  const isPendingAuthoritativeLayout = !content.content.finalLayout;
  const typography = getWallTextEditorTypography(content.content);
  const letterSpacing = getWallTextLetterSpacing(content.content);
  const previewDimension = isPendingAuthoritativeLayout || content.content.finalLayout?.textMode === "manual"
    ? getWallTextProportionalPreviewDimension : getWallTextReviewCardCappedDimension;

  return (
    <div
      className="flex flex-col justify-center text-center [paint-order:stroke_fill]"
      style={{
        boxSizing: "border-box",
        WebkitTextStroke: `${previewDimension(typography.outlineWidth)} #000`,
        color: content.textColor,
        fontFamily: typography.fontFamily,
        fontSize: previewDimension(typography.fontSize),
        fontWeight: typography.fontWeight,
        letterSpacing:
          letterSpacing === 0 ? "normal" : previewDimension(letterSpacing),
        paddingInline: previewDimension(WALL_TEXT_INLINE_SAFE_PADDING +
          (isPendingAuthoritativeLayout ? WALL_TEXT_OUTLINE_WIDTH + WALL_TEXT_RASTER_EDGE_GUARD / 2 : 0)),
        textShadow:
          typography.shadowOpacity > 0
            ? `0 ${previewDimension(1.2)} ${previewDimension(2)} rgb(0 0 0 / ${typography.shadowOpacity})`
            : "none",
        width: `${content.layout.textBox.width * 100}cqw`,
      }}
    >
      {isPendingAuthoritativeLayout ? (
        getWallTextManualBlocks(content.content.fullText).map((block, index) => (
          <p key={index} className="m-0 whitespace-pre-wrap" style={{
            lineHeight: WALL_TEXT_LINE_HEIGHT_FACTOR,
            marginBottom: previewDimension(block.gapAfterPx ?? 0),
            overflowWrap: "anywhere",
          }}>{block.lines.join("\n")}</p>
        ))
      ) : getWallTextRenderBlocks(content.content).map((segment, segmentIndex) => (
        <p
          key={`${segment.role}-${segmentIndex}`}
          className="m-0"
          style={{
            lineHeight: WALL_TEXT_LINE_HEIGHT_FACTOR,
            whiteSpace: "nowrap",
            marginBottom: segmentIndex < getWallTextRenderBlocks(content.content).length - 1
              ? previewDimension(segment.gapAfterPx ?? WALL_TEXT_SECTION_GAP) : 0,
          }}
        >
          {segment.lines.map((line, lineIndex) => (
            <span
              key={`${lineIndex}:${line}`}
              className="block whitespace-nowrap"
              style={{ whiteSpace: "nowrap" }}
            >
              {line}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

function StaticCreativeTextOverlay({
  content,
}: {
  content: TrendingHookEditContent | TrendingWallTextEditContent;
}) {
  if (content.format === "hook_video") {
    return (
      <div
        className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
        style={{
          left: `${content.position.x * 100}%`,
          top: `${content.position.y * 100}%`,
        }}
      >
        <HookOverlayText
          content={content}
          layout={getHookEditorLayout(content)}
        />
      </div>
    );
  }

  const box = content.layout.textBox;
  return (
    <div
      className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
      style={{
        left: `${(box.x + box.width / 2) * 100}%`,
        top: `${(box.y + box.height / 2) * 100}%`,
      }}
    >
      <WallTextOverlayText content={content} />
    </div>
  );
}

function VerticalVideoPreview({
  children,
  posterUrl,
  title,
  url,
}: {
  children: ReactNode;
  posterUrl: string | null;
  title: string;
  url: string | null;
}) {
  return (
    <div className="relative mx-auto aspect-[9/16] w-full max-w-[315px] overflow-hidden rounded-xl border border-border bg-[#171717] shadow-floating [container-type:inline-size]">
      {posterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={posterUrl}
          alt=""
          draggable={false}
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
      {url ? (
        <video
          key={url}
          src={url}
          poster={posterUrl ?? undefined}
          aria-label={`${title} editor preview`}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-white/55">
          <Film className="size-7" aria-hidden="true" />
        </div>
      )}
      {children}
    </div>
  );
}

function DraggableOverlay({
  ariaLabel,
  bounds = { maxX: 0.9, maxY: 0.9, minX: 0.1, minY: 0.1 },
  children,
  onPositionChange,
  position,
}: {
  ariaLabel: string;
  bounds?: { maxX: number; maxY: number; minX: number; minY: number };
  children: ReactNode;
  onPositionChange: (position: NormalizedTextPosition) => void;
  position: NormalizedTextPosition;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }

    const frame = layerRef.current?.parentElement;
    const rect = frame?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragOffsetRef.current = {
      x: (event.clientX - rect.left) / rect.width - position.x,
      y: (event.clientY - rect.top) / rect.height - position.y,
    };
    setDragging(true);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging || !event.currentTarget.hasPointerCapture(event.pointerId)) {
      return;
    }

    const frame = layerRef.current?.parentElement;
    const rect = frame?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    onPositionChange(
      clampNormalizedTextPosition(
        {
          x:
            (event.clientX - rect.left) / rect.width -
            dragOffsetRef.current.x,
          y:
            (event.clientY - rect.top) / rect.height -
            dragOffsetRef.current.y,
        },
        bounds,
      ),
    );
  }

  function finishPointer(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const delta = event.shiftKey ? 0.05 : 0.01;
    const offset =
      event.key === "ArrowLeft"
        ? { x: -delta, y: 0 }
        : event.key === "ArrowRight"
          ? { x: delta, y: 0 }
          : event.key === "ArrowUp"
            ? { x: 0, y: -delta }
            : event.key === "ArrowDown"
              ? { x: 0, y: delta }
              : null;

    if (!offset) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    onPositionChange(
      clampNormalizedTextPosition(
        { x: position.x + offset.x, y: position.y + offset.y },
        bounds,
      ),
    );
  }

  return (
    <div
      ref={layerRef}
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      className={cn(
        "absolute z-20 -translate-x-1/2 -translate-y-1/2 select-none outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black",
        dragging ? "cursor-grabbing" : "cursor-grab",
      )}
      style={{
        left: `${position.x * 100}%`,
        top: `${position.y * 100}%`,
        touchAction: "none",
      }}
      onPointerCancel={finishPointer}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointer}
      onKeyDown={handleKeyDown}
    >
      {children}
    </div>
  );
}

export function EditorFields({
  activeSlideIndex,
  content,
  onActiveSlideIndexChange,
  onContentChange,
  textEditScope = "slide",
  onTextEditScopeChange,
}: {
  activeSlideIndex: number;
  content: TrendingCreativeEditContent;
  onActiveSlideIndexChange: (index: number) => void;
  onContentChange: (content: TrendingCreativeEditContent) => void;
  textEditScope?: CarouselTextEditScope;
  onTextEditScopeChange?: (scope: CarouselTextEditScope) => void;
}) {
  if (content.format === "carousel") {
    const slide = content.slides[activeSlideIndex];
    if (!slide) return null;
    const overflowSlides = getCarouselTextOverflowSlides(content);
    const individualBodyStyle = Boolean(slide.textStyle && resolveCarouselManualTextStyle(slide).bodyStyleMode === "individual");

    const updateSlide = (
      field: "ctaText" | "headline" | "subtext",
      value: string,
    ) =>
      onContentChange({
        ...content,
        slides: content.slides.map((entry, index) =>
          index === activeSlideIndex ? { ...entry, [field]: value, textStyle: entry.textStyle || value.includes("\n") ? resolveCarouselManualTextStyle(entry) : entry.textStyle } : entry,
        ),
      });

    return (
      <div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Slide {activeSlideIndex + 1} of {content.slides.length}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Edit this slide’s existing copy.
            </p>
          </div>
          <div className="flex gap-1">
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Previous slide"
              disabled={activeSlideIndex === 0}
              onClick={() => onActiveSlideIndexChange(activeSlideIndex - 1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Next slide"
              disabled={activeSlideIndex >= content.slides.length - 1}
              onClick={() => onActiveSlideIndexChange(activeSlideIndex + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
        <FieldGroup className="mt-5">
          <Field>
            <FieldLabel htmlFor="trending-carousel-headline">
              {slide.slideNumber === 1 ? "Hook" : slide.hasHeading === false && !slide.subtext ? "Text" : "Headline (optional)"}
            </FieldLabel>
            <textarea
              id="trending-carousel-headline"
              rows={3}
              className="w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
              value={slide.headline}
              maxLength={180}
              onChange={(event) => updateSlide("headline", event.target.value)}
            />
            <p className="text-xs text-muted-foreground">Press Enter for a new line. Use Text width below to adjust wrapping.</p>
          </Field>
          {slide.slideNumber !== 1 ? (
            <Field>
              <FieldLabel htmlFor="trending-carousel-subtext">
                Supporting text
              </FieldLabel>
              <textarea
                id="trending-carousel-subtext"
                className="min-h-28 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
                value={slide.subtext}
                maxLength={360}
                onChange={(event) => updateSlide("subtext", event.target.value)}
              />
              <p className="text-xs text-muted-foreground">Press Enter for a new line, or leave a blank line between thoughts.</p>
            </Field>
          ) : null}
          {slide.slideNumber === content.slides.length || slide.ctaText ? (
            <Field>
              <FieldLabel htmlFor="trending-carousel-cta">CTA (optional)</FieldLabel>
              <Input id="trending-carousel-cta" value={slide.ctaText} maxLength={120} onChange={(event) => updateSlide("ctaText", event.target.value)} />
            </Field>
          ) : null}
        </FieldGroup>
        {slide.slideNumber !== 1 && content.slides.length > 2 && onTextEditScopeChange ? <div className="mt-4 rounded-lg border border-border px-3 py-2">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="accent-primary" checked={textEditScope === "body" && !individualBodyStyle} onChange={event => {
            onTextEditScopeChange(event.target.checked ? "body" : "slide");
            if (event.target.checked && individualBodyStyle) onContentChange({ ...content, slides: content.slides.map(entry => entry.slideId === slide.slideId ? { ...entry, textStyle: { ...resolveCarouselManualTextStyle(entry), bodyStyleMode: "shared" } } : entry) });
          }} />Apply styling to all body slides</label>
          <p className="mt-1 text-xs text-muted-foreground">{individualBodyStyle ? "Custom layout kept. Other slides’ shared changes will not replace it. Turn on to include this slide again." : textEditScope === "body" ? "Shares style and position across body slides, keeping individual custom layouts. Copy, images and hook stay separate." : "Only this slide changes. Its custom styling will be kept."}</p>
          <Button type="button" variant="ghost" size="sm" className="mt-1" onClick={() => onContentChange(applyCarouselBodyTextEdit(content, { ...slide, textStyle: { ...resolveCarouselManualTextStyle(slide), canvasEdgePlacement: true } }, "body", true))}>Use this layout on shared body slides</Button>
        </div> : null}
        <CarouselTextControls slide={slide} onChange={next => onContentChange(applyCarouselBodyTextEdit(content, next, textEditScope))} />
        {overflowSlides.length ? <div role="alert" className="mt-3 rounded-lg border border-destructive p-3 text-xs"><p>Review text fit on {overflowSlides.length === 1 ? "slide" : "slides"} {overflowSlides.map(entry => entry.slideNumber).join(", ")}. Copy has not been shortened or resized automatically.</p><div className="mt-1 flex flex-wrap gap-2">{overflowSlides.map(entry => <Button key={entry.slideId} type="button" variant="outline" size="sm" onClick={() => { onTextEditScopeChange?.("slide"); onActiveSlideIndexChange(content.slides.findIndex(item => item.slideId === entry.slideId)); }}>Review slide {entry.slideNumber}</Button>)}</div></div> : null}
      </div>
    );
  }

  if (content.format === "hook_video") {
    return (
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="trending-hook-text">Hook text</FieldLabel>
          <textarea
            id="trending-hook-text"
            value={content.hookText}
            maxLength={HOOK_TEXT_MAXIMUM_CHARACTERS}
            rows={HOOK_TEXT_MAXIMUM_LINES}
            wrap="off"
            onChange={(event) => {
              const hookText = event.target.value;
              onContentChange(createHookEditContent(hookText, content));
            }}
            className="min-h-24 w-full resize-y overflow-x-auto whitespace-pre rounded-lg border border-input bg-card px-3 py-2 text-sm font-medium leading-6 text-foreground shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30"
          />
          <FieldDescription>
            Use {HOOK_TEXT_MINIMUM_WORDS}–{HOOK_TEXT_MAXIMUM_WORDS} words and no
            more than {HOOK_TEXT_MAXIMUM_CHARACTERS} characters, with up to{" "}
            {HOOK_TEXT_MAXIMUM_LINES} lines. Press Enter where you want a line
            to end; the preview keeps those breaks.
          </FieldDescription>
        </Field>
        <TextColorPicker
          value={content.textColor}
          onChange={(textColor) => onContentChange({ ...content, textColor })}
        />
      </FieldGroup>
    );
  }

  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="trending-wall-text">Overlay copy</FieldLabel>
        <textarea
          id="trending-wall-text"
          value={content.content.fullText}
          maxLength={WALL_TEXT_MANUAL_MAX_CHARACTERS}
          rows={7}
          onChange={(event) =>
            onContentChange({
              ...content,
              content: {
                ...createWallTextEditContent(
                  event.target.value,
                  content.content,
                ),
                // Keep in-progress whitespace and the author's explicit breaks.
                fullText: event.target.value,
              },
            })
          }
          className="min-h-32 w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
        <FieldDescription>
          Your line breaks and paragraph spacing are kept. Long lines wrap to
          fit the text area at the fixed font size. Lists and short phrases are
          welcome; the complete text must fit inside the preview.
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="trending-wall-width">Text width</FieldLabel>
        <WallTextWidthControl
          id="trending-wall-width"
          layout={content.layout}
          onBoxChange={(textBox) => onContentChange(updateWallTextEditBox(content, textBox))}
        />
        <FieldDescription>
          Drag the side handles or use the slider to adjust wrapping. Drag the
          text to move it. A little padding stays on both sides of the video.
        </FieldDescription>
      </Field>
      <TextColorPicker
        value={content.textColor}
        onChange={(textColor) => onContentChange({ ...content, textColor })}
      />
    </FieldGroup>
  );
}

function TextColorPicker({
  onChange,
  value,
}: {
  onChange: (value: TrendingTextColor) => void;
  value: TrendingTextColor;
}) {
  return (
    <Field>
      <FieldLabel>Text color</FieldLabel>
      <div
        aria-label="Text color"
        className="flex flex-wrap gap-2"
        role="group"
      >
        {TRENDING_TEXT_COLOR_OPTIONS.map((option) => {
          const selected = option.value === value;

          return (
            <button
              key={option.value}
              type="button"
              aria-label={option.label}
              aria-pressed={selected}
              title={option.label}
              onClick={() => onChange(option.value)}
              className={cn(
                "relative flex size-10 items-center justify-center rounded-full border-2 bg-card shadow-xs transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                selected ? "border-foreground" : "border-border",
              )}
            >
              <span
                aria-hidden="true"
                className="size-7 rounded-full border border-black/15"
                style={{ backgroundColor: option.value }}
              />
              {selected ? (
                <Check
                  aria-hidden="true"
                  className="absolute size-4 text-black drop-shadow-[0_1px_1px_rgb(255_255_255_/_0.8)]"
                  strokeWidth={3}
                />
              ) : null}
            </button>
          );
        })}
      </div>
      <FieldDescription>
        The selected color is saved with the edit and used for export.
      </FieldDescription>
    </Field>
  );
}

function HyperHookLibrarySection({
  assets,
  content,
  error,
  folderOpen,
  loading,
  onAssign,
  onBack,
  onOpen,
  onRestore,
  onRetry,
}: {
  assets: CarouselHyperHookAsset[];
  content: TrendingCarouselEditContent;
  error: string | null;
  folderOpen: boolean;
  loading: boolean;
  onAssign: (asset: CarouselHyperHookAsset) => void;
  onBack: () => void;
  onOpen: () => void;
  onRestore: () => void;
  onRetry: () => void;
}) {
  const hookSlide = content.slides[0] ?? null;
  const selectedAssetId = hookSlide?.backgroundAssetId ?? null;
  const selectedHookImage = assets.some(
    (asset) => asset.id === selectedAssetId,
  );
  const hasCustomHook = Boolean(
    hookSlide &&
      hookSlide.backgroundAssetId !== hookSlide.originalBackgroundAssetId,
  );
  return (
    <section
      aria-labelledby="carousel-hook-library-heading"
      className="mt-7 border-t pt-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3
              id="carousel-hook-library-heading"
              className="text-sm font-semibold text-foreground"
            >
              Hook library
            </h3>
            <Badge variant="secondary">Slide 1 only</Badge>
          </div>
          <p className="mt-1 max-w-md text-xs leading-5 text-muted-foreground">
            Choose an image for the first slide. Other slides stay unchanged.
          </p>
        </div>
        {loading ? (
          <Spinner
            className="size-4 text-muted-foreground"
            aria-label="Loading Hook library"
          />
        ) : null}
      </div>

      {error && assets.length === 0 ? (
        <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={onRetry}
          >
            <RefreshCw />
            Retry
          </Button>
        </div>
      ) : !folderOpen ? (
        loading && assets.length === 0 ? (
          <Skeleton className="mt-4 h-16 rounded-xl" />
        ) : (
          <button
            type="button"
            onClick={onOpen}
            className="group mt-4 flex w-full items-center gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-foreground/30 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/60 text-muted-foreground">
              <Folder className="size-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-sm font-semibold">
                Hook library
                {selectedHookImage ? (
                  <Check className="size-4 text-primary" aria-label="Selected" />
                ) : null}
              </span>
              <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                {assets.length} {assets.length === 1 ? "image" : "images"}
              </span>
            </span>
            <ChevronRight
              className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </button>
        )
      ) : (
        <div className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={onBack}>
              <ChevronLeft />
              Back
            </Button>
            {hasCustomHook ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRestore}
              >
                Restore original image
              </Button>
            ) : null}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <FolderOpen className="size-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold">Hook library</p>
              <p className="text-xs text-muted-foreground">
                Choosing an image applies it directly to Slide 1.
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {assets.map((asset) => {
              const selected = asset.id === selectedAssetId;

              return (
                <button
                  key={asset.id}
                  type="button"
                  aria-label={`Use ${asset.name} on Slide 1`}
                  aria-pressed={selected}
                  onClick={() => onAssign(asset)}
                  className={cn(
                    "group relative aspect-[4/5] overflow-hidden rounded-lg border bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected
                      ? "border-foreground ring-2 ring-foreground/15"
                      : "border-border hover:border-foreground/30",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={asset.url}
                    alt=""
                    className="size-full object-cover transition-transform group-hover:scale-[1.02] motion-reduce:transition-none"
                    loading="lazy"
                  />
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-5 text-left text-[10px] font-medium text-white">
                    {asset.name}
                  </span>
                  {selected ? (
                    <span className="absolute left-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-foreground text-background">
                      <Check className="size-3.5" aria-hidden="true" />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function AppScreenshotsSection({
  activeSlideIndex,
  assets,
  content,
  error,
  loading,
  onActiveSlideIndexChange,
  onAssign,
  onRemove,
  onRestore,
  onRetry,
  onUpload,
  uploading,
}: {
  activeSlideIndex: number;
  assets: CarouselProductAsset[];
  content: TrendingCarouselEditContent;
  error: string | null;
  loading: boolean;
  onActiveSlideIndexChange: (index: number) => void;
  onAssign: (asset: CarouselProductAsset) => void;
  onRemove: (assetId: string) => void;
  onRestore: () => void;
  onRetry: () => void;
  onUpload: () => void;
  uploading: boolean;
}) {
  const activeSlide = content.slides[activeSlideIndex] ?? null;
  const eligibleSlideIndexes = getProductAssetEligibleSlideIndexes(content);
  const eligibleSlides = eligibleSlideIndexes.map((index) => ({
    index,
    slide: content.slides[index]!,
  }));
  const activeEligible = eligibleSlideIndexes.includes(activeSlideIndex);
  const hasCustomBackground = Boolean(
    activeSlide &&
      activeSlide.backgroundAssetId !== activeSlide.originalBackgroundAssetId,
  );

  return (
    <section
      aria-labelledby="carousel-app-screenshots-heading"
      className="mt-7 border-t pt-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3
            id="carousel-app-screenshots-heading"
            className="text-sm font-semibold text-foreground"
          >
            App Screenshots
          </h3>
          <p className="mt-1 max-w-md text-xs leading-5 text-muted-foreground">
            Save product screens once, then reuse one in an eligible Structure 2
            product slot. Your 1:2:2 image balance stays unchanged.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={uploading}
          onClick={onUpload}
        >
          {uploading ? (
            <Spinner  />
          ) : (
            <Upload />
          )}
          {uploading ? "Uploading…" : "Upload"}
        </Button>
      </div>

      {eligibleSlides.length > 0 ? (
        <div className="mt-4 rounded-xl border bg-muted/30 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-medium text-muted-foreground">
              Product reveal lane
            </span>
            {eligibleSlides.map(({ index, slide }) => (
              <Button
                key={slide.slideId}
                type="button"
                size="sm"
                variant={index === activeSlideIndex ? "default" : "outline"}
                onClick={() => onActiveSlideIndexChange(index)}
              >
                Slide {slide.slideNumber}
                {slide.productVisualEligibility === "preferred" ? (
                  <span className="opacity-70">Preferred</span>
                ) : null}
              </Button>
            ))}
            {hasCustomBackground ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={onRestore}
              >
                Use original image
              </Button>
            ) : null}
          </div>
          {!activeEligible ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Choose one of these slides before assigning a screenshot.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed p-3 text-xs leading-5 text-muted-foreground">
          This Structure 1 carousel keeps its original visuals. Screenshots saved
          here remain available for future Structure 2 carousels.
        </div>
      )}

      {error ? (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
          <p role="alert" className="text-xs leading-5 text-destructive">
            {error}
          </p>
          <Button type="button" size="sm" variant="ghost" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : null}

      {loading && assets.length === 0 ? (
        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="aspect-[4/5] rounded-lg" />
          ))}
        </div>
      ) : assets.length === 0 ? (
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-dashed p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <ImagePlus className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-medium">No app screenshots saved yet</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              JPG, PNG, or WebP up to 25 MB.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {assets.map((asset) => {
            const selected = activeSlide?.backgroundAssetId === asset.id;

            return (
              <div
                key={asset.id}
                className={cn(
                  "group relative overflow-hidden rounded-lg border bg-card shadow-xs",
                  selected ? "border-foreground ring-2 ring-foreground/15" : "border-border",
                )}
              >
                <button
                  type="button"
                  disabled={!activeEligible}
                  aria-label={`Use ${asset.fileName} on the selected slide`}
                  aria-pressed={selected}
                  onClick={() => onAssign(asset)}
                  className="relative block aspect-[4/5] w-full overflow-hidden bg-muted text-left disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={asset.url}
                    alt=""
                    className="size-full object-cover transition-transform group-hover:scale-[1.02] motion-reduce:transition-none"
                  />
                  {selected ? (
                    <span className="absolute left-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-foreground text-background shadow-sm">
                      <Check className="size-3.5" aria-hidden="true" />
                    </span>
                  ) : null}
                </button>
                <div className="flex items-center gap-1 border-t px-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
                    {asset.fileName}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${asset.fileName} from App Screenshots`}
                    title="Remove from App Screenshots"
                    onClick={() => onRemove(asset.id)}
                    className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CreativeAssetsSection({
  activeGroup,
  activeGroupId,
  assets,
  content,
  error,
  folderView,
  groups,
  loading,
  loadingGroupId,
  onAssetPreview,
  onBackToFolders,
  onCreativeAssetsOpen,
  onGroupOpen,
  onRetry,
  onUseAsset,
  onUseLibrary,
  selectedAssetId,
  sourceChoice,
  visibleAssets,
}: {
  activeGroup: CreativeAssetGroup | null;
  activeGroupId: string | null;
  assets: MediaAsset[];
  content: TrendingHookEditContent | TrendingWallTextEditContent;
  error: string | null;
  folderView: "folders" | "creative-assets" | "group";
  groups: CreativeAssetGroup[];
  loading: boolean;
  loadingGroupId: string | null;
  onAssetPreview: (asset: MediaAsset) => void;
  onBackToFolders: () => void;
  onCreativeAssetsOpen: () => void;
  onGroupOpen: (groupId: string) => void;
  onRetry: () => void;
  onUseAsset: (asset: MediaAsset) => void;
  onUseLibrary: () => void;
  selectedAssetId: string | null;
  sourceChoice: CreativeEditSourceChoice | null | undefined;
  visibleAssets: MediaAsset[];
}) {
  const activeAsset =
    visibleAssets.find((asset) => asset.id === selectedAssetId) ??
    visibleAssets[0] ??
    null;
  const librarySelected = Boolean(
    activeGroupId &&
      sourceChoice?.selectionKind === "group" &&
      sourceChoice.groupId === activeGroupId,
  );
  const activeVideoSelected = Boolean(
    activeAsset &&
      sourceChoice?.selectionKind === "asset" &&
      sourceChoice.mediaAssetId === activeAsset.id,
  );

  return (
    <section
      aria-labelledby="editor-assets-heading"
      className="mt-7 border-t pt-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="editor-assets-heading" className="text-sm font-semibold">
            Choose a video folder
          </h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Open Creative Assets or one of your groups, then choose the video
            you want to use.
          </p>
        </div>
        {loading ? (
          <Spinner
            className="size-4 text-muted-foreground"
            aria-label="Loading Creative Assets"
          />
        ) : null}
      </div>

      {loading && assets.length === 0 ? (
        <div className="mt-4 grid grid-cols-3 gap-2">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="aspect-[9/12] rounded-lg" />
          ))}
        </div>
      ) : error && assets.length === 0 && groups.length === 0 ? (
        <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={onRetry}
          >
            <RefreshCw data-icon="inline-start" />
            Try again
          </Button>
        </div>
      ) : assets.length === 0 && groups.length === 0 ? (
        <Empty className="mt-4 min-h-48">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Film />
            </EmptyMedia>
            <EmptyTitle>No ready videos yet</EmptyTitle>
            <EmptyDescription>
              Upload or generate a video in Creative Assets first.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent />
        </Empty>
      ) : (
        <>
          {error ? (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
              <p role="alert" className="text-xs font-medium text-destructive">
                {error}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRetry}
              >
                <RefreshCw data-icon="inline-start" />
                Retry
              </Button>
            </div>
          ) : null}

          {folderView === "folders" ? (
            <div className="mt-4">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Video folders
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <VideoFolderCard
                  description={`${assets.length} ready ${assets.length === 1 ? "video" : "videos"}`}
                  icon={<Film aria-hidden="true" />}
                  name="Creative Assets"
                  onOpen={onCreativeAssetsOpen}
                />
                {groups.map((group) => (
                  <VideoFolderCard
                    key={group.id}
                    description="Your video group"
                    icon={<Folder aria-hidden="true" />}
                    name={group.name}
                    onOpen={() => onGroupOpen(group.id)}
                  />
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border bg-muted/25 px-3 py-2.5">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={onBackToFolders}
                >
                  <ChevronLeft data-icon="inline-start" />
                  Back to folders
                </Button>
                <div className="min-w-0 text-right">
                  <p className="truncate text-xs font-semibold text-foreground">
                    {activeGroup?.name ?? "Creative Assets"}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {librarySelected
                      ? "Entire group selected"
                      : activeVideoSelected
                        ? "This video is selected"
                        : "Browse, then choose how to use it"}
                  </p>
                </div>
                {loadingGroupId === activeGroupId && activeGroupId ? (
                  <Spinner
                    className="size-3.5 text-muted-foreground"
                    aria-label="Loading group videos"
                  />
                ) : null}
              </div>

              {loadingGroupId === activeGroupId && activeGroupId ? (
                <Skeleton className="mx-auto mt-4 aspect-[9/16] w-full max-w-[218px] rounded-2xl" />
              ) : activeGroupId && visibleAssets.length === 0 ? (
                <p className="mt-3 rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                  This group has no ready videos.
                </p>
              ) : activeAsset ? (
                <>
                  <CreativeAssetDeck
                    activeAssetId={activeAsset.id}
                    assets={visibleAssets}
                    content={content}
                    onActiveAssetChange={onAssetPreview}
                  />

                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {activeGroup ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={librarySelected ? "default" : "outline"}
                        aria-pressed={librarySelected}
                        onClick={onUseLibrary}
                      >
                        {librarySelected ? (
                          <Check data-icon="inline-start" />
                        ) : (
                          <FolderOpen data-icon="inline-start" />
                        )}
                        Use entire group
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant={activeVideoSelected ? "default" : "outline"}
                      aria-pressed={activeVideoSelected}
                      className={activeGroup ? undefined : "sm:col-span-2"}
                      onClick={() => onUseAsset(activeAsset)}
                    >
                      {activeVideoSelected ? (
                        <Check data-icon="inline-start" />
                      ) : (
                        <Film data-icon="inline-start" />
                      )}
                      Use this video
                    </Button>
                  </div>

                  <p className="mt-2 text-center text-[11px] leading-4 text-muted-foreground">
                    {librarySelected
                      ? "The group stays linked. This visible video is the stable export choice."
                      : "A single-video choice stays fixed even if the folder changes."}
                  </p>
                </>
              ) : (
                <p className="mt-3 rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                  No ready videos are available in this folder.
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

function VideoFolderCard({
  description,
  icon,
  name,
  onOpen,
}: {
  description: string;
  icon: ReactNode;
  name: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="group flex min-h-24 items-center gap-3 rounded-xl border bg-card p-4 text-left shadow-xs transition-[border-color,background-color,transform] hover:-translate-y-0.5 hover:border-white/50 hover:bg-accent/35 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35 motion-reduce:transform-none"
      onClick={onOpen}
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border bg-muted text-muted-foreground transition-colors group-hover:border-white/30 group-hover:bg-primary/10 group-hover:text-primary [&_svg]:size-5">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">
          {name}
        </span>
        <span className="mt-1 block text-xs text-muted-foreground">
          {description}
        </span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transform-none"
      />
    </button>
  );
}

function CreativeAssetDeck({
  activeAssetId,
  assets,
  content,
  onActiveAssetChange,
}: {
  activeAssetId: string;
  assets: MediaAsset[];
  content: TrendingHookEditContent | TrendingWallTextEditContent;
  onActiveAssetChange: (asset: MediaAsset) => void;
}) {
  const dragStartRef = useRef<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const activeIndex = Math.max(
    0,
    assets.findIndex((asset) => asset.id === activeAssetId),
  );
  const activeAsset = assets[activeIndex] ?? assets[0];

  if (!activeAsset) {
    return null;
  }

  function showAsset(index: number) {
    const asset = assets[index];
    if (asset) {
      onActiveAssetChange(asset);
    }
  }

  function finishGesture(event: ReactPointerEvent<HTMLDivElement>) {
    const start = dragStartRef.current;
    dragStartRef.current = null;

    if (start !== null) {
      const distance = event.clientX - start;
      if (distance <= -44 && activeIndex < assets.length - 1) {
        showAsset(activeIndex + 1);
      } else if (distance >= 44 && activeIndex > 0) {
        showAsset(activeIndex - 1);
      }
    }

    setDragOffset(0);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <div className="mt-4">
      <div className="flex items-center justify-center gap-3">
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label="Previous library video"
          disabled={activeIndex === 0}
          onClick={() => showAsset(activeIndex - 1)}
        >
          <ChevronLeft />
        </Button>

        <div
          role="group"
          tabIndex={0}
          aria-label={`${activeAsset.title}. Video ${activeIndex + 1} of ${assets.length}. Swipe or use arrow keys to browse.`}
          className="relative aspect-[9/16] w-full max-w-[218px] cursor-grab touch-pan-y overflow-hidden rounded-2xl border border-white/15 bg-[#171717] shadow-floating outline-none transition-[transform,box-shadow] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:cursor-grabbing motion-reduce:transition-none [container-type:inline-size]"
          style={{
            transform: `translateX(${dragOffset}px) rotate(${dragOffset / 22}deg)`,
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" && activeIndex > 0) {
              event.preventDefault();
              showAsset(activeIndex - 1);
            } else if (
              event.key === "ArrowRight" &&
              activeIndex < assets.length - 1
            ) {
              event.preventDefault();
              showAsset(activeIndex + 1);
            }
          }}
          onPointerCancel={(event) => {
            dragStartRef.current = null;
            setDragOffset(0);
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
          }}
          onPointerDown={(event) => {
            if (event.pointerType === "mouse" && event.button !== 0) {
              return;
            }
            dragStartRef.current = event.clientX;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (dragStartRef.current === null) {
              return;
            }
            setDragOffset(
              Math.max(-70, Math.min(70, event.clientX - dragStartRef.current)),
            );
          }}
          onPointerUp={finishGesture}
        >
          {activeAsset.thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={activeAsset.thumbnailUrl}
              alt=""
              draggable={false}
              className="pointer-events-none absolute inset-0 size-full object-cover"
            />
          ) : null}
          <video
            key={activeAsset.url}
            src={activeAsset.url}
            poster={activeAsset.thumbnailUrl ?? undefined}
            aria-label={`${activeAsset.title} library preview`}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            className="pointer-events-none absolute inset-0 size-full object-cover"
          />
          <StaticCreativeTextOverlay content={content} />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3 pb-3 pt-10 text-white">
            <p className="truncate text-xs font-semibold">{activeAsset.title}</p>
            <p className="mt-0.5 text-[10px] text-white/70">
              {activeIndex + 1} of {assets.length}
            </p>
          </div>
        </div>

        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label="Next library video"
          disabled={activeIndex >= assets.length - 1}
          onClick={() => showAsset(activeIndex + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
      <p className="mt-2 text-center text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
        Swipe to audition
      </p>
    </div>
  );
}

function EditorLoading() {
  return (
    <div className="grid min-h-[590px] gap-6 p-6 lg:grid-cols-2">
      <Skeleton className="mx-auto aspect-[9/16] w-full max-w-[315px] rounded-xl" />
      <div className="space-y-5">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-32 w-full" />
      </div>
    </div>
  );
}

function EditorLoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <Empty className="min-h-[520px] rounded-none border-0">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Film />
        </EmptyMedia>
        <EmptyTitle>Could not open this edit</EmptyTitle>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button type="button" variant="outline" onClick={onRetry}>
          <RefreshCw data-icon="inline-start" />
          Try again
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function toSourceChoice(
  edit: TrendingCreativeEditRecord,
): CreativeEditSourceChoice | undefined {
  const source = edit.source;
  if (!source) return undefined;

  return source.selectionKind === "group" && source.groupId
    ? {
        groupId: source.groupId,
        resolvedAssetId: source.resolvedAssetId,
        selectionKind: "group",
      }
    : {
        mediaAssetId: source.mediaAssetId ?? source.resolvedAssetId,
        selectionKind: "asset",
      };
}

function toPatchPayload(
  edit: TrendingCreativeEditRecord,
  content: TrendingCreativeEditContent,
  source: CreativeEditSourceChoice | null | undefined,
) {
  if (content.format === "carousel") {
    return {
      assignmentId: edit.assignmentId,
      expectedRevision: edit.revision,
      slides: content.slides.map((slide) => ({
        backgroundAssetId: slide.backgroundAssetId,
        ctaText: slide.ctaText,
        headline: slide.headline,
        slideId: slide.slideId,
        slideNumber: slide.slideNumber,
        subtext: slide.subtext,
        textPosition: slide.textPosition,
        textStyle: slide.textStyle ?? null,
      })),
    };
  }

  if (content.format === "hook_video") {
    return {
      assignmentId: edit.assignmentId,
      expectedRevision: edit.revision,
      hookText: content.hookText,
      position: content.position,
      textColor: content.textColor,
      ...(source !== undefined ? { source } : {}),
    };
  }

  return {
    assignmentId: edit.assignmentId,
    expectedRevision: edit.revision,
    fullText: content.content.fullText,
    ...(source !== undefined ? { source } : {}),
    textColor: content.textColor,
    textBox: content.layout.textBox,
  };
}

function validateContent(content: TrendingCreativeEditContent) {
  if (content.format === "carousel") {
    for (const slide of content.slides) if (slide.textStyle && !createCarouselManualLayout(slide).fits) return `Slide ${slide.slideNumber}: reduce the font size or shorten the text to fit.`;
  }
  if (content.format === "hook_video") {
    try {
      createHookTextLayout(content.hookText, {
        fontSize: content.fontSize,
        layoutVersion: content.layoutVersion,
        lines: content.lines,
      });
    } catch (error) {
      return error instanceof Error
        ? error.message
        : `Hook text must contain at least ${HOOK_TEXT_MINIMUM_CHARACTERS} characters.`;
    }
  }

  if (content.format === "wall_text") {
    try {
      validateWallTextManualCopy(content.content.fullText);
    } catch (error) {
      return error instanceof Error ? error.message : "Review the overlay copy before saving.";
    }
  }

  return null;
}

function isProductAssetEligibleSlide(
  slide: TrendingCarouselEditContent["slides"][number],
) {
  return (
    slide.structureId === "structure_2" &&
    (slide.productVisualEligibility === "allowed" ||
      slide.productVisualEligibility === "preferred")
  );
}

function getProductAssetEligibleSlideIndexes(
  content: TrendingCarouselEditContent,
) {
  const originallyAssignedProductIndex = content.slides.findIndex(
    (slide) => slide.originalVisualRole === "product_asset",
  );

  if (
    originallyAssignedProductIndex >= 0 &&
    isProductAssetEligibleSlide(content.slides[originallyAssignedProductIndex]!)
  ) {
    return [originallyAssignedProductIndex];
  }

  return content.slides.flatMap((slide, index) =>
    isProductAssetEligibleSlide(slide) ? [index] : [],
  );
}

function isReadyVideoAsset(asset: MediaAsset) {
  return (
    asset.status === "ready" &&
    (asset.collection === "video" || asset.collection === "influencer") &&
    asset.mimeType.startsWith("video/")
  );
}

async function requireToken() {
  const token = await getCurrentUserIdToken();
  if (!token) throw new Error("Sign in before editing this creative.");
  return token;
}

function getApiError(value: unknown, fallback: string) {
  return value &&
    typeof value === "object" &&
    "error" in value &&
    typeof value.error === "string"
    ? value.error
    : fallback;
}

function getErrorMessage(value: unknown, fallback: string) {
  return value instanceof Error && value.message ? value.message : fallback;
}

export type {
  TrendingCarouselEditContent,
  TrendingHookEditContent,
  TrendingWallTextEditContent,
};
