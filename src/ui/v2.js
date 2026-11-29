import {
  ActionRowBuilder,
  ComponentType,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder
} from 'discord.js';

export function text(content) {
  return new TextDisplayBuilder().setContent(String(content));
}

export function subtext(content) {
  const lines = String(content)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (line.startsWith('-# ') ? line : `-# ${line}`));
  return text(lines.join('\n'));
}

export function sep(large = false) {
  return new SeparatorBuilder()
    .setDivider(true)
    .setSpacing(large ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small);
}

function toTextDisplays(lines) {
  const arr = Array.isArray(lines) ? lines : [lines];
  return arr
    .filter((line) => line !== null && line !== undefined && line !== false && String(line).length > 0)
    .slice(0, 3)
    .map((line) => (line instanceof TextDisplayBuilder ? line : text(line)));
}

export function sectionThumb(lines, imageUrl, description = '') {
  const thumb = new ThumbnailBuilder().setURL(imageUrl);
  if (description) thumb.setDescription(description);
  return new SectionBuilder()
    .addTextDisplayComponents(...toTextDisplays(lines))
    .setThumbnailAccessory(thumb);
}

export function sectionBtn(lines, buttonBuilder) {
  return new SectionBuilder()
    .addTextDisplayComponents(...toTextDisplays(lines))
    .setButtonAccessory(buttonBuilder);
}

export function gallery(items) {
  const built = items
    .filter(Boolean)
    .slice(0, 10)
    .map((item) => {
      const normalized = typeof item === 'string' ? { url: item } : item;
      const entry = new MediaGalleryItemBuilder().setURL(normalized.url);
      if (normalized.description) entry.setDescription(normalized.description);
      return entry;
    });
  return new MediaGalleryBuilder().addItems(...built);
}

export function card(accentColor, items = []) {
  const container = new ContainerBuilder();
  if (typeof accentColor === 'number') {
    container.setAccentColor(accentColor);
  }
  for (const item of items) {
    if (!item) continue;
    if (item instanceof TextDisplayBuilder) {
      container.addTextDisplayComponents(item);
    } else if (item instanceof SectionBuilder) {
      container.addSectionComponents(item);
    } else if (item instanceof SeparatorBuilder) {
      container.addSeparatorComponents(item);
    } else if (item instanceof MediaGalleryBuilder) {
      container.addMediaGalleryComponents(item);
    } else if (item instanceof ActionRowBuilder) {
      container.addActionRowComponents(item);
    } else {
      throw new TypeError(`Unsupported Container item: ${item?.constructor?.name || typeof item}`);
    }
  }
  return container;
}

export function v2Payload({ components = [], files = [], ephemeral = false } = {}) {
  const flags = ephemeral
    ? (MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral)
    : MessageFlags.IsComponentsV2;
  return {
    components,
    files,
    flags
  };
}

export function withEphemeral(payload = {}) {
  return {
    ...payload,
    flags: (payload.flags || 0) | MessageFlags.Ephemeral
  };
}

export function stripEphemeralFlag(flags) {
  if (!flags) return undefined;
  const cleaned = flags & ~MessageFlags.Ephemeral;
  return cleaned || undefined;
}

export function toV2UpdatePayload(view = {}) {
  return {
    components: view.components || [],
    files: view.files || [],
    attachments: [],
    flags: (view.flags || 0) | MessageFlags.IsComponentsV2
  };
}

function serializeComponent(node) {
  return typeof node?.toJSON === 'function' ? node.toJSON() : node;
}

export function inspectV2Components(components = []) {
  let componentCount = 0;
  let textLength = 0;
  const textContents = [];
  const customIds = [];
  const seenIds = new Set();
  const duplicateCustomIds = [];
  const mediaUrls = [];
  const actionRows = [];

  function walk(raw) {
    if (!raw) return;
    const node = serializeComponent(raw);
    if (!node || typeof node !== 'object') return;
    if (node.type !== undefined) componentCount += 1;

    if (node.type === ComponentType.TextDisplay && typeof node.content === 'string') {
      textContents.push(node.content);
      textLength += node.content.length;
    }
    if (typeof node.custom_id === 'string' && node.custom_id.length > 0) {
      customIds.push(node.custom_id);
      if (seenIds.has(node.custom_id)) duplicateCustomIds.push(node.custom_id);
      seenIds.add(node.custom_id);
    }
    if (node.type === ComponentType.Thumbnail && node.media?.url) {
      mediaUrls.push(node.media.url);
    }
    if (node.type === ComponentType.MediaGallery && Array.isArray(node.items)) {
      for (const it of node.items) {
        if (it?.media?.url) mediaUrls.push(it.media.url);
      }
    }
    if (node.type === ComponentType.ActionRow) {
      actionRows.push(node);
    }
    if (node.accessory) walk(node.accessory);
    if (Array.isArray(node.components)) {
      for (const child of node.components) walk(child);
    }
  }

  for (const c of components) walk(c);
  return {
    componentCount,
    textLength,
    textContents,
    customIds,
    duplicateCustomIds,
    mediaUrls,
    actionRows
  };
}
