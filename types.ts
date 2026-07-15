
export enum GenerationStatus {
  IDLE = 'IDLE',
  RESEARCHING = 'RESEARCHING', // Gemini 3 Pro Thinking
  STRUCTURING = 'STRUCTURING', // Gemini Flash Lite
  DRAFTING = 'DRAFTING', // Gemini Flash / Pro
  DESIGNING = 'DESIGNING', // Imagen 4
  PACKAGING = 'PACKAGING', // Sales assets
  FINALIZING = 'FINALIZING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED'
}

export interface AssetChapter {
  title: string;
  content: string;
  /** True when generation failed and the placeholder content should be regenerated. */
  failed?: boolean;
}

export interface AudienceProfile {
  who: string;
  currentState: string;
  desiredState: string;
  objections: string[];
}

export interface HormoziOffer {
  dreamOutcome: string;
  perceivedLikelihood: string;
  timeDelay: string;
  effortSacrifice: string;
}

export interface MarketResearch {
  painPoints: string[];
  solutions: string[];
  audienceProfile: AudienceProfile;
  marketAngle: string;
  hormoziOffer: HormoziOffer;
}

export interface OutlineSection {
  title: string;
  purpose: string;
  bullets: string[];
}

export interface BookStructure {
  selectedTitle: string;
  subtitle: string;
  rationale: string;
  outline: OutlineSection[];
  coverImagePrompt: string;
}

export interface BonusItem {
  title: string;
  description: string;
  icon: string;
  value: string;
}

export interface Workbook {
  title: string;
  description: string;
  icon: string;
  value: string;
  sections: string[];
}

export interface OTO {
  title: string;
  description: string;
  icon: string;
  price: string;
  originalPrice: string;
  bullets: string[];
}

export interface ValueStack {
  bonuses: BonusItem[];
  workbook: Workbook;
  oto: OTO;
  /** Suggested front-end price for the ebook itself, e.g. "$27" */
  suggestedPrice: string;
  /** Total perceived value of the full stack, e.g. "$412" */
  totalValue: string;
}

export interface PricingTier {
  name: string;
  price: string;
  tagline: string;
  includes: string[];
  highlighted?: boolean;
}

export interface LaunchEmail {
  day: string;
  subject: string;
  body: string;
}

export interface SalesAssets {
  /** Long-form sales page copy in Markdown. */
  salesPage: string;
  emails: LaunchEmail[];
  socialPosts: string[];
  pricingTiers: PricingTier[];
}

export interface AssetPackage {
  id: string;
  keyword: string;
  title: string;
  subtitle: string;
  targetAudience: string;
  // Hormozi Offer Details
  painPoints: string[];
  dreamOutcome: string;
  coverImageBase64: string | null;
  coverImagePrompt: string;
  chapters: AssetChapter[];
  /** The generated outline, kept so chapters can be regenerated with full context. */
  outline: OutlineSection[];
  valueStack: ValueStack;
  salesAssets: SalesAssets | null;
  createdAt: Date;
}

/** Lightweight record persisted to localStorage for the Library view. */
export interface StoredAsset extends Omit<AssetPackage, 'createdAt'> {
  createdAt: string;
}

export interface User {
  id: string;
  email: string;
  credits: number;
}

export interface GenerationStep {
  id: number;
  label: string;
  status: 'pending' | 'active' | 'completed';
}

export type AspectRatio = '1:1' | '3:4' | '4:3' | '16:9' | '9:16';

export interface ImageEditRequest {
  image: string; // base64
  prompt: string;
  mimeType: string;
}
