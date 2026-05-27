const GROUP_WITH_OPACITY_REGEX =
  /<g\b(?=[^>]*\bopacity=(["'])([^"']+)\1)([^>]*)>((?:(?!<g\b|<\/g>)[\s\S])*)<\/g>/gi;
const GROUP_OPACITY_ATTRIBUTE_REGEX = /\s+opacity=(["'])[^"']+\1/gi;
const ANY_GROUP_OPACITY_ATTRIBUTE_REGEX =
  /<g\b([^>]*?)\s+opacity=(["'])[^"']+\2([^>]*)>/gi;
const SVG_CHILD_ELEMENT_REGEX =
  /<(path|circle|rect|line|polyline|polygon|ellipse|text|image|use)\b(?![^>]*\bopacity=)([^>]*)>/gi;

export const sanitizePptMasterSvgForQualityCheck = (svg: string): string => {
  let previousSvg: string;
  let sanitizedSvg = svg;

  do {
    previousSvg = sanitizedSvg;
    sanitizedSvg = sanitizedSvg.replace(
      GROUP_WITH_OPACITY_REGEX,
      (_match, _quote: string, opacity: string, attributes: string, content: string) => {
        const sanitizedAttributes = attributes.replace(
          GROUP_OPACITY_ATTRIBUTE_REGEX,
          '',
        );
        const sanitizedContent = content.replace(
          SVG_CHILD_ELEMENT_REGEX,
          (_childMatch, tagName: string, childAttributes: string) =>
            `<${tagName} opacity="${opacity}"${childAttributes}>`,
        );

        return `<g${sanitizedAttributes}>${sanitizedContent}</g>`;
      },
    );
  } while (sanitizedSvg !== previousSvg);

  return sanitizedSvg.replace(
    ANY_GROUP_OPACITY_ATTRIBUTE_REGEX,
    '<g$1$3>',
  );
};
