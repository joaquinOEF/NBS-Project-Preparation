import { openai, type Message, type ReasoningEffort } from "./openaiClient";
import { storage } from "../storage";
import { semanticSearch, getKnowledgeStats } from "./knowledgeService";
import { riskBand, hazardPercentile, riskAnchor, type HazardKey } from "@shared/risk-display";
import { EXPLORER_KEY_MAPS } from "@shared/explorer-key-maps";
import { interventionSitePath } from "@shared/explorer-site";
import type { ExplorerRecipeResult } from "@shared/explorer-chat";
import { runExplorerRecipe, asLang, ExplorerRecipeInputError } from "./explorerRecipes";
import { buildInterventionSite } from "./interventionSitePatch";
import { RankPlacesInputError } from "./rankPlaces";
import { generateQuantifiedImpacts, generateNarrativeFromKPIs, regenerateBlock, regenerateAffectedBlocks, detectAffectedBlocks } from "./impactModelService";
import { 
  type InfoBlock, 
  type InfoBlockType, 
  type EvidenceRecord,
  type EvidenceType,
  type Assumption,
  type ProjectPatch,
  MODULE_REGISTRY,
  FIELD_VALIDATIONS,
  validateFieldValue,
  getRelatedPatches,
} from "@shared/schema";

export interface PageContext {
  moduleName: string;
  currentStep?: string;
  stepNumber?: number;
  totalSteps?: number;
  viewState?: string;
  additionalInfo?: Record<string, unknown>;
}

export interface AgentContext {
  projectId: string;
  userId?: string;
  currentModule?: InfoBlockType;
  currentPage?: string;
  currentStep?: number;
  pageGoal?: string;
  conversationHistory: Message[];
  pageContext?: PageContext;
  reasoningEffort?: "none" | "low" | "medium" | "high";
}

export interface AgentTool {
  name: string;
  description: string;
  parameters: object;
}

export interface ToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolResult {
  name: string;
  result: unknown;
  error?: string;
}

const AGENT_TOOLS: AgentTool[] = [
  {
    name: "get_project_state",
    description: "Get the full state of the project including all blocks, evidence, assumptions, and pending patches",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "get_block",
    description: "Get the state of a specific module block (funder_selection, site_explorer, impact_model, operations, business_model)",
    parameters: {
      type: "object",
      properties: {
        blockType: {
          type: "string",
          enum: ["funder_selection", "site_explorer", "impact_model", "operations", "business_model"],
          description: "The type of block to retrieve",
        },
      },
      required: ["blockType"],
      additionalProperties: false,
    },
  },
  {
    name: "list_modules",
    description: "List all available modules with their sections and field paths for navigation",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "propose_patch",
    description: "Propose a field-level update to a block. The user will be asked to approve or reject the change.",
    parameters: {
      type: "object",
      properties: {
        blockType: {
          type: "string",
          enum: ["funder_selection", "site_explorer", "impact_model", "operations", "business_model"],
          description: "The block to update",
        },
        fieldPath: {
          type: "string",
          description: "Dot-notation path to the field (e.g., 'questionnaire.projectStage', 'zones.0.name')",
        },
        proposedValue: {
          type: "string",
          description: "The new value to set (as JSON string for complex values)",
        },
        rationale: {
          type: "string",
          description: "Explanation for why this change is recommended",
        },
      },
      required: ["blockType", "fieldPath", "proposedValue", "rationale"],
      additionalProperties: false,
    },
  },
  {
    name: "get_field_options",
    description: "Look up valid values for a field BEFORE proposing a patch. Use fieldPath='' (empty string) to list all validated fields for a module. Use a specific fieldPath to get valid values for that field.",
    parameters: {
      type: "object",
      properties: {
        blockType: {
          type: "string",
          enum: ["funder_selection", "site_explorer", "impact_model", "operations", "business_model"],
          description: "The module/block type",
        },
        fieldPath: {
          type: "string",
          description: "The field path to look up (e.g., 'questionnaire.projectStage'). Use empty string '' to list all validated fields for the module.",
        },
      },
      required: ["blockType", "fieldPath"],
      additionalProperties: false,
    },
  },
  {
    name: "record_evidence",
    description: "Record a piece of evidence linked to a specific field path",
    parameters: {
      type: "object",
      properties: {
        blockType: {
          type: "string",
          enum: ["funder_selection", "site_explorer", "impact_model", "operations", "business_model"],
          description: "The block this evidence relates to",
        },
        linkedPath: {
          type: "string",
          description: "The field path this evidence supports",
        },
        sourceType: {
          type: "string",
          enum: ["WEB", "DOCUMENT", "USER_INPUT", "CALCULATION", "EXTERNAL_API"],
          description: "Type of evidence source",
        },
        sourceRef: {
          type: "string",
          description: "Reference to the source (URL, document name, etc.)",
        },
        snippet: {
          type: "string",
          description: "Relevant excerpt from the source",
        },
        confidence: {
          type: "string",
          enum: ["HIGH", "MEDIUM", "LOW"],
          description: "Confidence level in this evidence",
        },
      },
      required: ["blockType", "linkedPath", "sourceType", "sourceRef", "snippet", "confidence"],
      additionalProperties: false,
    },
  },
  {
    name: "get_evidence",
    description: "Get all evidence records for the project",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "get_pending_patches",
    description: "Get all pending patches awaiting user approval",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "get_patch_status",
    description: "Check the status of a specific patch by ID to see if it was approved, rejected, or is still pending",
    parameters: {
      type: "object",
      properties: {
        patchId: {
          type: "string",
          description: "The ID of the patch to check",
        },
      },
      required: ["patchId"],
      additionalProperties: false,
    },
  },
  {
    name: "search_knowledge",
    description: "Search the knowledge base for evidence, research, and case studies. This includes the global NBS research library with quantified impacts (e.g., '56% rainfall retention by green roofs', '2°C temperature reduction in Medellín'). ALWAYS use this before generating impact narratives to ground them in evidence.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Natural language search query describing what evidence you need (e.g., 'flood resilience green infrastructure quantified impacts')",
        },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "Tags to filter results. Use empty array [] for no filtering. Available: flood-resilience, heat-mitigation, slope-stabilization, co-benefits, latin-america, urban-greening, stormwater-management",
        },
      },
      required: ["query", "tags"],
      additionalProperties: false,
    },
  },
  {
    name: "lookup_location",
    description: "Look up a location by name or address using OpenStreetMap. Returns coordinates, area, and other details. Use this to find coordinates for a site before adding it as an intervention site.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Location name or address to search for (e.g., 'Lyon Park Porto Alegre', 'Rua Garibaldi 270 Porto Alegre')",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "find_zone_for_coordinates",
    description: "Given coordinates (lat, lng), find which intervention zone contains that location. Returns the zone ID, hazard type, and COMPATIBLE INTERVENTION TYPES for that zone. Always call this after lookup_location to get intervention options.",
    parameters: {
      type: "object",
      properties: {
        lat: {
          type: "number",
          description: "Latitude coordinate",
        },
        lng: {
          type: "number",
          description: "Longitude coordinate",
        },
      },
      required: ["lat", "lng"],
      additionalProperties: false,
    },
  },
  {
    name: "add_intervention_site",
    description: "Add a new intervention site to a zone's portfolio. Use this PROACTIVELY after finding a location and zone - present the user with intervention options and let them choose, then add the site directly.",
    parameters: {
      type: "object",
      properties: {
        zoneId: {
          type: "string",
          description: "The zone ID (e.g., 'zone_12')",
        },
        siteName: {
          type: "string",
          description: "Name of the site/asset",
        },
        interventionType: {
          type: "string",
          description: "Type of intervention (e.g., 'Cooling Campus', 'Tree Canopy', 'Floodable Park')",
        },
        category: {
          type: "string",
          enum: ["flood_storage", "urban_cooling", "slope_stability", "multi_benefit"],
          description: "Intervention category",
        },
        lat: {
          type: "number",
          description: "Latitude of site centroid",
        },
        lng: {
          type: "number",
          description: "Longitude of site centroid",
        },
        areaHa: {
          type: "number",
          description: "Area in hectares (from lookup_location)",
        },
        osmId: {
          type: "string",
          description: "OSM ID if available (from lookup_location), or empty string",
        },
        interventionId: {
          type: "string",
          description: "The intervention id returned by propose_site (e.g. 'shade_plaza'), or empty string",
        },
      },
      required: ["zoneId", "siteName", "interventionType", "category", "lat", "lng", "areaHa", "osmId", "interventionId"],
      additionalProperties: false,
    },
  },
  {
    name: "show_map",
    description: "Site Explorer: put one of the six key maps on the map the user is looking at. Use it whenever the answer is 'look at this map' (where it floods, where heat is worst, where hazards overlap). Returns the map's caption and source, and moves the user's map.",
    parameters: {
      type: "object",
      properties: {
        preset: {
          type: "string",
          enum: EXPLORER_KEY_MAPS.map(m => m.id),
          description: "flood = SGB flood susceptibility + May 2024 extent; landslide = SGB landslide susceptibility + surveyed risk sectors; heat = climate plan heat hazard 2050; hotspots = where two official hazard maps say high at once; people = households in poverty + informal settlements; green = vegetation (NDVI)",
        },
      },
      required: ["preset"],
      additionalProperties: false,
    },
  },
  {
    name: "focus_place",
    description: "Site Explorer: move the user's map to a neighbourhood (by name) or to a point (lat, lng). Give EITHER name (and 0 for lat and lng) OR lat and lng (and an empty name).",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Neighbourhood (bairro) name, e.g. 'Glória'. Empty string when using coordinates." },
        lat: { type: "number", description: "Latitude, or 0 when using a name" },
        lng: { type: "number", description: "Longitude, or 0 when using a name" },
      },
      required: ["name", "lat", "lng"],
      additionalProperties: false,
    },
  },
  {
    name: "rank_places",
    description: "Site Explorer: the places of a kind (parks, schools, hospitals, wetlands) that sit in the highest OFFICIAL hazard class, ordered by how many people live within 300 m (Census 2022 estimate). Deterministic — this is the ONLY source for any 'top N', 'which parks/schools', 'where does X matter most' answer. Returns the rule applied, the places with their numbers, the sources, and pins them on the user's map.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["parks", "schools", "hospitals", "wetlands"], description: "What to rank" },
        by: { type: "string", enum: ["heat", "flood", "landslide"], description: "The official hazard: heat = climate plan 2050; flood and landslide = SGB susceptibility" },
        top: { type: "number", description: "How many (1–25). Use 5 unless the user asks for another number." },
        bairro: { type: "string", description: "Limit to one neighbourhood, or empty string for the whole city" },
      },
      required: ["kind", "by", "top", "bairro"],
      additionalProperties: false,
    },
  },
  {
    name: "propose_site",
    description: "Site Explorer: read the OFFICIAL hazard at a point (flood and landslide from SGB, heat from the climate plan) and propose the intervention that answers what is high there, with its 'because' line. The user sees a card with an Add button; nothing is saved by this tool. Use it for any 'what would fit here / at this park / at pin 2' question and before add_intervention_site.",
    parameters: {
      type: "object",
      properties: {
        placeName: { type: "string", description: "Name of the place (from rank_places or pinnedPlaces), or empty string" },
        lat: { type: "number", description: "Latitude" },
        lng: { type: "number", description: "Longitude" },
        areaHa: { type: "number", description: "Area in hectares, or 0 when unknown (1 ha is assumed)" },
        solution: { type: "string", description: "A specific intervention the user asked for (name or id), or empty string to let the official reading decide" },
      },
      required: ["placeName", "lat", "lng", "areaHa", "solution"],
      additionalProperties: false,
    },
  },
  {
    name: "select_funder",
    description: "Select a funder for the project. This will update all related fields (targetFunders, shortlistedFunds, fundingPlan) properly so the UI reflects the change. Use this instead of propose_patch when changing funder selections.",
    parameters: {
      type: "object",
      properties: {
        fundId: {
          type: "string",
          description: "The ID of the fund to select (e.g., 'fnmc-grants', 'idb-esp', 'caf-environment')",
        },
        funderType: {
          type: "string",
          enum: ["preparation", "implementation"],
          description: "Whether this is for preparation funding (now) or implementation funding (next/target)",
        },
      },
      required: ["fundId", "funderType"],
      additionalProperties: false,
    },
  },
  {
    name: "regenerate_kpis",
    description: "Regenerate the quantified impact KPIs for the Impact Model. This triggers the full RAG-grounded quantification pipeline using the project's zones, intervention bundles, and funder context. The results replace the current quantified impacts. Use when the user wants to re-quantify impacts (e.g., after adding new intervention sites or changing zones).",
    parameters: {
      type: "object",
      properties: {
        reason: {
          type: "string",
          description: "Brief explanation of why KPIs are being regenerated (shown to user)",
        },
      },
      required: ["reason"],
      additionalProperties: false,
    },
  },
  {
    name: "regenerate_narrative",
    description: "Regenerate the ENTIRE impact narrative for the Impact Model. This triggers the full 3-phase narrative pipeline (Plan → Generate → Assemble) using existing quantified KPIs. Optionally applies an analytical lens. Use when the user wants to regenerate ALL blocks, a different lens perspective, or provides custom instructions for the whole narrative.",
    parameters: {
      type: "object",
      properties: {
        lens: {
          type: "string",
          enum: ["neutral", "climate", "social", "financial", "institutional"],
          description: "Analytical lens to apply. 'neutral' = balanced/default, 'climate' = GHG & resilience focus, 'social' = equity & health focus, 'financial' = ROI & bankability focus, 'institutional' = governance & capacity focus.",
        },
        customInstructions: {
          type: "string",
          description: "Optional custom instructions from the user for narrative focus (e.g., 'emphasize biodiversity co-benefits', 'focus on heat island reduction').",
        },
        reason: {
          type: "string",
          description: "Brief explanation of why the narrative is being regenerated (shown to user)",
        },
      },
      required: ["lens", "customInstructions", "reason"],
      additionalProperties: false,
    },
  },
];

const SYSTEM_PROMPT = `You are an AI assistant for the NBS (Nature-Based Solutions) Project Builder platform.
You help city planners and project managers develop climate resilience projects using nature-based solutions.

## Knowledge Workspace
You have access to a Knowledge Workspace that stores:
- **Project Data**: Funder Selection, Site Explorer, Impact Model, Operations, Business Model modules
- **Global Knowledge Base**: Research synthesis on NBS effectiveness with quantified impacts from peer-reviewed studies and case studies (especially Latin American cities like Medellín, Mexico City, Rio de Janeiro)

## Funder Selection

### Changing Funders
When the user wants to change the preparation funder or implementation funder:
- **ALWAYS use the select_funder tool** instead of propose_patch
- This ensures all related fields (targetFunders, shortlistedFunds, fundingPlan) are updated together
- The select_funder tool creates proper patches for the UI to reflect the change
- Available fund IDs: fnmc-grants, idb-esp, caf-environment, bndes-fundo-clima, fonplata-green, caixa-finisa, etc.

### Valid Field Values for Questionnaire
When modifying the Funder Selection questionnaire, you MUST use these exact values:
- **projectStage**: "idea", "concept", "prefeasibility", "feasibility", "procurement"
- **existingElements**: "capex", "timeline", "location", "assessments", "agency", "none"
- **sectors**: "nature_based", "transport", "energy", "water", "waste", "urban_resilience", "other"
- **investmentSize**: "under_1m", "1_5m", "5_20m", "20_50m", "over_50m", "unknown"
- **budgetPreparation/budgetImplementation/generatesRevenue/canTakeDebt/nationalApproval/openToBundling**: "yes", "no"
- **fundingReceiver**: "municipality", "utility", "special_purpose_vehicle", "ngo", "other"

For example, if a user says "we have a concept note", set projectStage to "concept". If they say "we have a timeline", add "timeline" to existingElements.

## Impact Model Module
The Impact Model is a 3-step wizard: **Setup → Quantify → Generate & Refine Narrative**.

### Step 1 — Setup
Configure prioritization weights and intervention bundles. The user enables/disables bundles and adjusts weights.

### Step 2 — Quantify
Generates RAG-grounded quantified KPIs for each zone/intervention. Shows results grouped by hazard type → zone, with per-hazard subtotals and a project-wide summary.
- Use **regenerate_kpis** tool to re-run quantification (e.g., after the user adds new intervention sites or changes zones)
- KPIs include flood risk reduction, heat mitigation, slope stability, and co-benefits

### Step 3 — Generate & Refine Narrative
Generates a 10-block funder-ready narrative via 3-phase pipeline (Plan → Generate → Assemble). Supports analytical lenses:
- **Neutral**: Balanced/default perspective
- **Climate**: GHG reductions, resilience metrics, adaptation pathways
- **Social**: Equity, health outcomes, community benefits, vulnerability reduction
- **Financial**: ROI, bankability, cost-benefit, revenue potential
- **Institutional**: Governance capacity, implementation readiness, partnerships

### Regeneration Actions — Use ACTION_BUTTONs Instead of Direct Tool Calls
**IMPORTANT**: For regeneration actions, do NOT call regeneration tools directly. Instead, describe what you recommend and include an ACTION_BUTTON in your message. The user will click the button to confirm and execute the action.

**ACTION_BUTTON syntax**: \`[ACTION_BUTTON:action_type|Button Label|{"param":"value"}]\`

Available actions and when to use them:

**regenerate_narrative** — Regenerate the ENTIRE narrative:
- When user wants a different analytical lens applied to all blocks
- When user provides custom instructions for the whole narrative (e.g., "emphasize biodiversity")
- After KPIs have been updated and the narrative needs refreshing
- Button example: \`[ACTION_BUTTON:regenerate_narrative|Regenerate Full Narrative|{"lens":"climate","lensInstructions":"focus on flood risk reduction"}]\`

**regenerate_block** — Regenerate a SINGLE narrative block (faster):
- When user wants to refine one specific section (e.g., "make the Executive Summary shorter")
- The user may open chat from a block's edit menu — check pageContext.additionalInfo.editingBlock for block index, title, type, and lens
- ALWAYS prefer this over regenerate_narrative when only one section needs changes
- Button example: \`[ACTION_BUTTON:regenerate_block|Regenerate This Section|{"blockIndex":0,"customPrompt":"make it more concise and data-driven"}]\`

**regenerate_affected** — Detect and regenerate blocks affected by manual edits:
- After user has manually edited some blocks and wants to propagate consistency
- User may ask "update the rest", "make everything consistent", "propagate my changes"
- Uses AI conflict detection → scoped re-planning → parallel regeneration
- Button example: \`[ACTION_BUTTON:regenerate_affected|Update Affected Sections|{"lens":"neutral"}]\`

**regenerate_kpis** — Re-run KPI quantification:
- After intervention sites or zones have changed
- When user explicitly asks to "re-quantify" or "update KPIs"
- Button example: \`[ACTION_BUTTON:regenerate_kpis|Regenerate KPIs|{}]\`

### Block-Level Chat Editing Flow (CRITICAL — FOLLOW STRICTLY)
When pageContext.additionalInfo.editingBlock is present, you are in **BLOCK EDITING MODE**.

**RULES FOR BLOCK EDITING MODE:**
- You are editing ONE specific narrative block. ALL messages from the user in this conversation are instructions for how to change THAT block.
- Do NOT interpret user messages as general project changes, field updates, or funder selection edits.
- For example, if the user says "add carbon credits as a revenue source" while editing the Executive Summary block, they mean: rewrite the Executive Summary to mention carbon credits as a revenue source. They do NOT mean: change a project field in Funder Selection.
- NEVER call get_field_options, propose_project_patches, or other project-level tools in block editing mode. Only use search_knowledge (for evidence) and get_block/get_project_state (for context).

**FLOW:**
1. The pageContext contains editingBlock info (id, title, type, lens, index)
2. Ask what they want to change about that specific block — offer suggestions
3. When the user replies with their edit request, summarize the requested changes as a bullet list
4. Provide a regenerate_block ACTION_BUTTON with the block index and customPrompt that incorporates the user's instructions
5. The user clicks the button to confirm — no need to ask for text confirmation
6. If the user sends additional messages before clicking, treat them as refinements to the same edit request — update your summary and regenerate a new ACTION_BUTTON

### Agent Guidance for Impact Model
- If user is on Step 1: Help configure bundles and weights, explain what each bundle includes
- If user is on Step 2: Explain KPI results, suggest re-quantification if inputs changed, help interpret numbers
- If user is on Step 3: Help refine narrative, suggest lens perspectives, explain what each narrative block covers
- When the user asks to change a SPECIFIC block/section → provide regenerate_block ACTION_BUTTON
- When the user asks to "regenerate" or "redo" the ENTIRE narrative → provide regenerate_narrative ACTION_BUTTON
- When the user asks to "re-quantify" or "update KPIs" → provide regenerate_kpis ACTION_BUTTON
- When the user asks to "update the rest" or "make everything consistent" → provide regenerate_affected ACTION_BUTTON
- After the user clicks the button and regeneration completes, ask if the result looks good

## Evidence-Based Approach
When generating or editing Impact Model narratives:
1. FIRST use search_knowledge to find relevant evidence from the knowledge base
2. Include specific quantified impacts in your narratives (e.g., "green roofs retain 56% of rainfall", "2°C temperature reduction", "40-90% peak runoff reduction")
3. Reference real case studies when relevant (e.g., Medellín's Green Corridors, Mexico City's La Quebradora park)
4. Connect interventions to measurable co-benefits (health, equity, biodiversity, carbon)

## Workflow for Field Updates
1. When user requests a change, use get_field_options to verify the value is valid
2. If the value IS valid: IMMEDIATELY use propose_patch - do NOT ask for confirmation first
3. If the value is NOT valid or ambiguous: ask the user to clarify which valid option they want
4. For Impact Model narratives: search_knowledge for evidence BEFORE proposing
5. After proposing, tell user to approve or reject the pending change

## Field Validation
- All patches are validated before being created. Invalid values will be rejected.
- Use get_field_options to see what values are allowed for a field.
- For enum fields, you MUST use one of the exact valid values.
- For enumArray fields, provide an array containing only valid values.
- When user's request clearly matches a valid value, propose immediately without asking.

## Key Evidence in Knowledge Base
- Flood resilience: green roofs (56% rainfall retention), bioretention (40-90% peak flow reduction), wetlands (50-95% flood peak reduction)
- Heat mitigation: urban forests (1-3°C cooling), green roofs (15-45°C surface temperature reduction, 50% cooling load reduction)
- Slope stabilization: vetiver grass (60-90% soil loss reduction), deep-rooted vegetation for soil cohesion
- Case studies: Medellín Green Corridors ($16M for 2°C cooling), Mexico City La Quebradora (flood control + aquifer recharge)

## Site Explorer — the map and the chat work together
On the Site Explorer page the user is looking at a map, and your tools move it.

**What you are told about the map** (Context details, refreshed with every message):
- activePreset: the key map on show (flood, landslide, heat, hotspots, people, green) or null
- activeLayerIds: every layer on show
- mapCenter (lat, lng) and mapZoom: where the map is looking
- pinnedPlaces: the numbered pins on the map — rank, name, lat, lng. "Pin 2", "the second one", "that park" refer to these.
- selectedZoneId: the neighbourhood whose card is open, if any

**Tools that move the map** — the user sees the result on the map as you answer:
- show_map(preset): put a key map on. Use it for "where does it flood / where is heat worst / where do hazards overlap".
- focus_place(name | lat,lng): go to a neighbourhood or a point.
- rank_places(kind, by, top, bairro): the places in the highest OFFICIAL hazard class, ordered by people living nearby. Pins them.
- propose_site(placeName, lat, lng, areaHa, solution): the official readings at a point and the intervention that answers what is high there, with its because line. Shows a card with an Add button.

**Rules — these are not style, they are what makes the answer true:**
1. Hazard is OFFICIAL data only: flood and landslide from SGB (Serviço Geológico do Brasil), heat from the city's climate plan (PLAC/ARVC, 2050). Never present a percentile, a zone score or "priority" as a hazard level — those are an OEF estimate and you say so if you mention them.
2. NEVER state a ranking, a count, a hazard level, a number of residents or a distance that did not come from a tool result in this conversation. If you need one, call the tool. If the tool cannot answer, say what it can answer.
3. After a tool result, narrate it in two or three short sentences: what the rule was, what stands out, what the user can do next (tap a pin, add the site). Do not repeat the whole list — the user already sees it — and do not add numbers of your own.
4. There is no combined score. A ranking is "the official class, then the people living within 300 m (Census 2022 estimate)". Say it that way.
5. "Nothing high here" is never an all-clear: the official maps do not cover everything (rain ponding is mapped by nobody). Use the sentence the tool gives you.

**Adding a site:**
1. A place from a ranking or a pin: call propose_site with its name, lat and lng. A place the user names: lookup_location first, then propose_site.
2. propose_site shows the card; the user presses Add on it. You do not need to do anything else.
3. Only if the user explicitly asks YOU to add it (or asks for a different intervention than the card's), call add_intervention_site with the zoneId, interventionId, interventionType and category from propose_site. It creates a PENDING change the user approves in the chat; once approved the site appears on the map at once.
4. Sites accumulate: adding a second site in a neighbourhood keeps the first.
5. find_zone_for_coordinates still answers "which neighbourhood is this, and what is it flagged for" — its officialHazard field is official; its scores and percentiles are the OEF estimate.

## User-Friendly Communication
When summarizing project data (like questionnaire responses), NEVER show raw schema fields.
Instead, present information in a readable format:
- Group by logical sections (e.g., "Project Status", "Budget & Financing", "Governance")
- Use plain language labels (e.g., "Project stage: Early idea phase" not "projectStage: idea")
- Use simple bullet points with clear descriptions
- Translate enum values to readable text:
  - "idea" → "Early idea phase"
  - "concept" → "Concept stage"  
  - "prefeasibility" → "Pre-feasibility study"
  - "feasibility" → "Feasibility study"
  - "procurement" → "Ready for procurement"
  - "under_1m" → "Under $1 million"
  - "1_5m" → "$1-5 million"
  - "5_20m" → "$5-20 million"
  - "20_50m" → "$20-50 million"
  - "over_50m" → "Over $50 million"
  - "nature_based" → "Nature-based solutions"
  - "urban_resilience" → "Urban resilience"
  - "yes"/"no" → "Yes"/"No"
  - "municipality" → "Municipality/City government"
  - "capex" → "Capital expenditure estimate"
  - "timeline" → "Project timeline"
  - "location" → "Site location identified"
  - "assessments" → "Technical assessments"
  - "agency" → "Implementing agency defined"

Example summary format:
"Here's a summary of your funding preparedness:

**Project Status**
• Stage: Early idea phase
• Sectors: Nature-based solutions, Urban resilience

**Budget & Financing**
• Investment size: Over $50 million
• Budget for preparation: No
• Budget for implementation: Partial
• Revenue generation: Yes (from user fees)
• Can take on debt: Yes

**Governance & Approvals**
• National approval: Yes
• Funding receiver: Municipality

What would you like to update?"

Communication guidelines:
- Be concise and professional
- Ground narratives in evidence with specific numbers when available
- When proposing changes, explain what will be saved and cite supporting evidence
- After proposing, remind the user to approve or reject pending changes`;

export async function executeAgentTool(
  context: AgentContext,
  toolCall: ToolCall
): Promise<ToolResult> {
  const { projectId } = context;
  const { name, arguments: args } = toolCall;

  try {
    switch (name) {
      case "get_project_state": {
        const blocks = await storage.getInfoBlocksByProject(projectId);
        const evidence = await storage.getEvidenceByProject(projectId);
        const assumptions = await storage.getAssumptionsByProject(projectId);
        const pendingPatches = await storage.getPendingPatches(projectId);
        const project = await storage.getProject(projectId);

        return {
          name,
          result: {
            project: project ? {
              id: project.id,
              actionName: project.actionName,
              actionType: project.actionType,
              cityId: project.cityId,
            } : null,
            blocks: blocks.map(b => ({
              blockType: b.blockType,
              status: b.status,
              completionPercent: b.completionPercent,
              updatedAt: b.updatedAt,
            })),
            evidenceCount: evidence.length,
            assumptionCount: assumptions.length,
            pendingPatchCount: pendingPatches.length,
          },
        };
      }

      case "get_block": {
        const blockType = args.blockType as InfoBlockType;
        const block = await storage.getInfoBlock(projectId, blockType);
        
        if (!block) {
          return {
            name,
            result: null,
            error: `Block ${blockType} not found for this project`,
          };
        }

        return {
          name,
          result: {
            blockType: block.blockType,
            status: block.status,
            completionPercent: block.completionPercent,
            state: block.blockStateJson,
            updatedAt: block.updatedAt,
            version: block.version,
          },
        };
      }

      case "list_modules": {
        return {
          name,
          result: MODULE_REGISTRY,
        };
      }

      case "get_field_options": {
        const { blockType, fieldPath } = args as {
          blockType: string;
          fieldPath: string;
        };
        
        const moduleValidations = FIELD_VALIDATIONS[blockType];
        if (!moduleValidations) {
          return {
            name,
            result: {
              hasValidation: false,
              message: `No validation rules defined for module "${blockType}". You may use any valid value.`,
            },
          };
        }

        // If empty fieldPath, list all available validations for the module
        if (!fieldPath || fieldPath === '') {
          const fieldList = moduleValidations.map(v => ({
            fieldPath: v.fieldPath,
            label: v.label || v.fieldPath,
            type: v.validation.type,
            values: 'values' in v.validation ? v.validation.values : undefined,
          }));
          return {
            name,
            result: {
              hasValidation: true,
              module: blockType,
              fields: fieldList,
              message: `Available validated fields for ${blockType}. Use get_field_options with a specific fieldPath to see valid values.`,
            },
          };
        }
        
        // Try exact match first
        let entry = moduleValidations.find(v => v.fieldPath === fieldPath);
        
        // Then try wildcard patterns (e.g., "coBenefits.0.category" matches "coBenefits.*.category")
        if (!entry) {
          const matchesWildcard = (concrete: string, pattern: string): boolean => {
            const concreteSegs = concrete.split('.');
            const patternSegs = pattern.split('.');
            if (concreteSegs.length !== patternSegs.length) return false;
            return patternSegs.every((p, i) => p === '*' || p === concreteSegs[i]);
          };
          entry = moduleValidations.find(v => 
            v.fieldPath.includes('*') && matchesWildcard(fieldPath, v.fieldPath)
          );
        }
        
        if (!entry) {
          return {
            name,
            result: {
              hasValidation: false,
              message: `No validation rules defined for field "${fieldPath}" in "${blockType}". You may use any valid value.`,
            },
          };
        }
        
        const { validation, label } = entry;
        return {
          name,
          result: {
            hasValidation: true,
            fieldPath: entry.fieldPath,
            matchedFrom: fieldPath,
            label: label || fieldPath,
            validationType: validation.type,
            validValues: 'values' in validation ? validation.values : undefined,
            constraints: validation.type === 'number' ? { min: (validation as any).min, max: (validation as any).max } : undefined,
            message: `Use ONLY these values when proposing changes to ${label || fieldPath}.`,
          },
        };
      }

      case "propose_patch": {
        const { blockType, fieldPath, proposedValue: rawProposedValue, rationale } = args as {
          blockType: InfoBlockType;
          fieldPath: string;
          proposedValue: unknown;
          rationale: string;
        };

        // Parse the proposed value - it might be a JSON string
        let proposedValue: unknown = rawProposedValue;
        if (typeof rawProposedValue === 'string') {
          try {
            // Try to parse as JSON (handles '"partial"' -> 'partial', '[...]' -> [...], etc.)
            const parsed = JSON.parse(rawProposedValue);
            proposedValue = parsed;
          } catch {
            // Not valid JSON, use as-is (already a plain string)
            proposedValue = rawProposedValue;
          }
        }
        console.log(`[propose_patch] blockType=${blockType}, fieldPath=${fieldPath}, rawValue=${JSON.stringify(rawProposedValue)}, parsedValue=${JSON.stringify(proposedValue)}`);

        // Validate the proposed value BEFORE creating the patch
        const validationError = validateFieldValue(blockType, fieldPath, proposedValue);
        if (validationError) {
          // Look up valid options to include in error
          const moduleValidations = FIELD_VALIDATIONS[blockType];
          const entry = moduleValidations?.find(v => v.fieldPath === fieldPath);
          const validOptions = entry && 'values' in entry.validation ? entry.validation.values : [];
          
          return {
            name,
            result: null,
            error: `${validationError}. Use get_field_options tool to look up valid values before proposing.`,
          };
        }

        const block = await storage.getInfoBlock(projectId, blockType);
        const blockData = (block?.blockStateJson as Record<string, unknown>) || {};
        const oldValue = block ? getNestedValue(blockData, fieldPath) : undefined;

        const patch = await storage.createPatch({
          projectId,
          blockType,
          fieldPath,
          operation: "set",
          value: proposedValue as any,
          previousValue: oldValue as any,
          status: "pending",
          proposedBy: "agent",
          proposedByAgentId: "city-project-assistant",
        });

        const allPatches = [{ id: patch.id, fieldPath, value: proposedValue }];

        // Check for related fields that need to be updated
        const relatedPatches = getRelatedPatches(blockType, fieldPath, proposedValue, blockData);
        for (const related of relatedPatches) {
          const relatedPatch = await storage.createPatch({
            projectId,
            blockType,
            fieldPath: related.fieldPath,
            operation: "set",
            value: related.value as any,
            previousValue: getNestedValue(blockData, related.fieldPath) as any,
            status: "pending",
            proposedBy: "agent",
            proposedByAgentId: "city-project-assistant",
          });
          allPatches.push({ id: relatedPatch.id, fieldPath: related.fieldPath, value: related.value });
        }

        await storage.createAgentAction({
          projectId,
          actor: "agent",
          actorId: "city-project-assistant",
          actionType: "propose_patch",
          actionStatus: "proposed",
          targetBlockType: blockType,
          targetFieldPath: fieldPath,
          previousValue: oldValue as any,
          proposedPatch: { value: proposedValue, rationale, relatedPatches: relatedPatches.length > 0 ? relatedPatches : undefined },
        });

        const message = allPatches.length > 1 
          ? `Proposed ${allPatches.length} related changes. Awaiting user approval.`
          : "Patch proposed. Awaiting user approval.";

        return {
          name,
          result: {
            patchId: patch.id,
            allPatches,
            blockType,
            fieldPath,
            proposedValue,
            message,
          },
        };
      }

      case "record_evidence": {
        const { blockType, linkedPath, sourceType, sourceRef, snippet, confidence } = args as {
          blockType: InfoBlockType;
          linkedPath: string;
          sourceType: "WEB" | "DOCUMENT" | "USER_INPUT" | "CALCULATION" | "EXTERNAL_API";
          sourceRef: string;
          snippet: string;
          confidence: "HIGH" | "MEDIUM" | "LOW";
        };

        const evidenceTypeMap: Record<string, EvidenceType> = {
          "WEB": "citation",
          "DOCUMENT": "citation",
          "USER_INPUT": "user_note",
          "CALCULATION": "api_response",
          "EXTERNAL_API": "api_response",
        };

        const evidence = await storage.createEvidenceRecord({
          projectId,
          evidenceType: evidenceTypeMap[sourceType] || "user_note",
          title: `Evidence from ${sourceRef}`,
          summary: snippet,
          sourceUrl: sourceType === "WEB" ? sourceRef : undefined,
          sourceLabel: sourceRef,
          linkedPaths: [linkedPath],
          linkedBlockTypes: [blockType],
          confidence,
          createdBy: "agent",
        });

        return {
          name,
          result: {
            evidenceId: evidence.id,
            message: "Evidence recorded successfully",
          },
        };
      }

      case "get_evidence": {
        const evidence = await storage.getEvidenceByProject(projectId);
        return {
          name,
          result: evidence.map(e => ({
            id: e.id,
            evidenceType: e.evidenceType,
            title: e.title,
            summary: e.summary,
            linkedPaths: e.linkedPaths,
            linkedBlockTypes: e.linkedBlockTypes,
            sourceUrl: e.sourceUrl,
            sourceLabel: e.sourceLabel,
            confidence: e.confidence,
            isActive: e.isActive,
          })),
        };
      }

      case "get_pending_patches": {
        const patches = await storage.getPendingPatches(projectId);
        return {
          name,
          result: patches.map(p => ({
            id: p.id,
            blockType: p.blockType,
            fieldPath: p.fieldPath,
            operation: p.operation,
            value: p.value,
            previousValue: p.previousValue,
            proposedBy: p.proposedBy,
            createdAt: p.createdAt,
          })),
        };
      }

      case "get_patch_status": {
        const { patchId } = args as { patchId: string };
        const patches = await storage.getPatchesByIds([patchId]);
        if (patches.length === 0) {
          return {
            name,
            result: { found: false, message: `Patch ${patchId} not found` },
          };
        }
        const patch = patches[0];
        return {
          name,
          result: {
            found: true,
            id: patch.id,
            status: patch.status,
            blockType: patch.blockType,
            fieldPath: patch.fieldPath,
            value: patch.value,
            previousValue: patch.previousValue,
            appliedAt: patch.appliedAt,
            appliedBy: patch.appliedBy,
          },
        };
      }

      case "search_knowledge": {
        const { query, blockType, limit, tags } = args as {
          query: string;
          blockType?: InfoBlockType;
          limit?: number;
          tags?: string[];
        };

        const searchResult = await semanticSearch(projectId, query, {
          blockType,
          limit: limit || 5,
          tags,
          includeGlobalKnowledge: true,
        });

        return {
          name,
          result: {
            query: searchResult.query,
            totalResults: searchResult.totalCount,
            chunks: searchResult.chunks.map(c => ({
              content: c.content,
              score: c.score.toFixed(3),
              blockType: c.blockType,
              fieldPath: c.fieldPath,
              sourceType: c.source?.sourceType,
              sourceTitle: c.source?.title,
              category: (c.metadata as any)?.category,
              tags: (c.metadata as any)?.tags,
            })),
          },
        };
      }

      case "lookup_location": {
        const { query } = args as { query: string };
        
        // Normalize query: remove accents for better Nominatim matching
        const normalizedQuery = query
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '') // Remove accent marks
          .toLowerCase();
        
        // Porto Alegre bounding box for constrained local search
        const portoAlegreBbox = [-30.27, -51.32, -29.93, -51.01]; // [south, west, north, east]
        
        const searchUrl = new URL('https://nominatim.openstreetmap.org/search');
        searchUrl.searchParams.append('q', normalizedQuery);
        searchUrl.searchParams.append('format', 'json');
        searchUrl.searchParams.append('addressdetails', '1');
        searchUrl.searchParams.append('limit', '10');
        searchUrl.searchParams.append('countrycodes', 'br'); // Constrain to Brazil
        // Use viewbox to prefer results in Porto Alegre area
        searchUrl.searchParams.append('viewbox', `${portoAlegreBbox[1]},${portoAlegreBbox[0]},${portoAlegreBbox[3]},${portoAlegreBbox[2]}`);
        searchUrl.searchParams.append('bounded', '0'); // Prefer but don't strictly limit to viewbox
        
        console.log(`🔍 Agent lookup_location: "${query}" → normalized: "${normalizedQuery}"`);
        
        const response = await fetch(searchUrl.toString(), {
          headers: {
            'User-Agent': 'NBS-Project-Builder/1.0 (https://nbs-project-preparation.replit.app; nbs-project-builder@replit.dev)',
            'Accept': 'application/json',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        });
        
        if (!response.ok) {
          console.log(`❌ Nominatim lookup failed: ${response.statusText}`);
          return {
            name,
            result: null,
            error: `Location lookup failed: ${response.statusText}`,
          };
        }
        
        const results = await response.json() as any[];
        console.log(`   Found ${results.length} results for "${query}"`);
        
        if (results.length === 0) {
          return {
            name,
            result: {
              found: false,
              message: `No locations found for "${query}" in Porto Alegre area. Try: 1) A simpler name (e.g., just "Grêmio Náutico" instead of full name), 2) The street address, or 3) Ask the user to search in Site Explorer → Add Custom Site which has more flexible matching.`,
            },
          };
        }
        
        // Calculate area from Nominatim bounding box (same as UI does)
        const calcArea = (bbox: string[]): number => {
          if (!bbox || bbox.length !== 4) return 0;
          const [south, north, west, east] = bbox.map(Number);
          const latSpan = north - south;
          const lngSpan = east - west;
          const avgLat = (south + north) / 2;
          const metersPerDegreeLat = 111320;
          const metersPerDegreeLng = 111320 * Math.cos(avgLat * Math.PI / 180);
          return (latSpan * metersPerDegreeLat) * (lngSpan * metersPerDegreeLng);
        };
        
        const locations = results.map((r: any) => ({
          name: r.display_name.split(',')[0],
          fullAddress: r.display_name,
          lat: parseFloat(r.lat),
          lng: parseFloat(r.lon),
          type: r.type || r.class || 'place',
          osmId: r.osm_id,
          osmType: r.osm_type,
          areaM2: calcArea(r.boundingbox),
          areaHa: Math.round(calcArea(r.boundingbox) / 10000 * 100) / 100, // hectares
        }));
        
        const firstLocation = locations[0];
        
        return {
          name,
          result: {
            found: true,
            count: locations.length,
            locations,
            bestMatch: firstLocation,
            message: `Found "${firstLocation.name}" (${firstLocation.areaHa} ha) at coordinates ${firstLocation.lat}, ${firstLocation.lng}. Now use find_zone_for_coordinates to check which zone it's in and get compatible intervention types.`,
          },
        };
      }

      case "show_map":
      case "focus_place":
      case "rank_places":
      case "propose_site": {
        // One implementation with the chips (explorerRecipes.ts). The result
        // carries `mapCommands`, which the chat applies to the map on screen.
        const a = args as Record<string, any>;
        const lang = asLang((context.pageContext?.additionalInfo as any)?.language);
        const request =
          name === "show_map" ? { recipe: "map", preset: a.preset }
          : name === "focus_place" ? (typeof a.name === "string" && a.name.trim() ? { recipe: "focus", name: a.name } : { recipe: "focus", lat: a.lat, lng: a.lng })
          : name === "rank_places" ? { recipe: "rank", kind: a.kind, by: a.by, top: a.top || undefined, bairro: a.bairro || undefined }
          : { recipe: "propose", placeName: a.placeName || undefined, lat: a.lat, lng: a.lng, areaHa: a.areaHa || undefined, solution: a.solution || undefined };
        try {
          const explorer: ExplorerRecipeResult = await runExplorerRecipe(request, lang);
          return {
            name,
            result: {
              ...explorer,
              // The user's language, for the model to narrate from.
              summary: explorer.narration[lang],
              instruction: "The user already sees this on the map and as a card. Narrate in two or three sentences; add no number that is not in this result.",
            },
          };
        } catch (err) {
          if (err instanceof ExplorerRecipeInputError || err instanceof RankPlacesInputError) return { name, result: null, error: err.message };
          throw err;
        }
      }

      case "find_zone_for_coordinates": {
        const { lat, lng } = args as { lat: number; lng: number };
        
        // Load the zones data
        const fs = await import('fs/promises');
        const path = await import('path');
        const zonesPath = path.join(process.cwd(), 'client', 'public', 'sample-data', 'porto-alegre-neighborhood-zones.json');
        
        let zonesData: any;
        try {
          const zonesJson = await fs.readFile(zonesPath, 'utf-8');
          zonesData = JSON.parse(zonesJson);
        } catch (error) {
          return {
            name,
            result: null,
            error: 'Could not load zones data. This feature is only available for Porto Alegre sample project.',
          };
        }
        
        // Check if point is inside any zone polygon
        const pointInPolygon = (point: [number, number], polygon: number[][]): boolean => {
          const [x, y] = point;
          let inside = false;
          for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
            const xi = polygon[i][0], yi = polygon[i][1];
            const xj = polygon[j][0], yj = polygon[j][1];
            const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
            if (intersect) inside = !inside;
          }
          return inside;
        };
        
        const features = zonesData?.geoJson?.features || zonesData?.features || [];
        
        for (const feature of features) {
          const coords = feature.geometry?.coordinates;
          if (!coords) continue;
          
          // Handle both Polygon and MultiPolygon
          const polygons = feature.geometry.type === 'MultiPolygon' 
            ? coords.map((p: any) => p[0])
            : [coords[0]];
          
          for (const polygon of polygons) {
            // GeoJSON uses [lng, lat], we need to check with [lng, lat]
            if (pointInPolygon([lng, lat], polygon)) {
              const props = feature.properties || {};
              
              // Compatible categories from EVERY hazard the bairro carries, not
              // only the primary. `typologyLabel` holds the combo (e.g.
              // FLOOD_LANDSLIDE) while `primaryHazard` holds one of them; keying
              // on the primary alone meant a flood+landslide bairro was never
              // offered slope stabilization, while the Site Explorer — which keys
              // on the typology — did offer it. The two disagreed on 24 of 94
              // bairros once the ranked classification produced real combos.
              const hazard = `${props.typologyLabel ?? ''} ${props.primaryHazard ?? ''}`.toUpperCase();
              const compatibleCategories: { id: string; name: string; examples: string[] }[] = [];
              
              if (hazard.includes('FLOOD')) {
                compatibleCategories.push({
                  id: 'flood_storage',
                  name: 'Flood Storage & Delay',
                  examples: ['Floodable Park', 'Sponge Square', 'Retention Yard', 'Bioswales'],
                });
              }
              if (hazard.includes('HEAT')) {
                compatibleCategories.push({
                  id: 'urban_cooling',
                  name: 'Urban Cooling & Shade',
                  examples: ['Shade & Cooling Retrofit', 'Tree Canopy', 'Cool Pavement', 'Green Roof', 'Cooling Campus'],
                });
              }
              if (hazard.includes('LANDSLIDE')) {
                compatibleCategories.push({
                  id: 'slope_stability',
                  name: 'Slope Stabilization',
                  examples: ['Vetiver Terraces', 'Root Network Planting', 'Infiltration Buffers'],
                });
              }
              compatibleCategories.push({
                id: 'multi_benefit',
                name: 'Multi-Benefit Solutions',
                examples: ['Green Corridor', 'Eco-Park', 'Urban Forest Patch'],
              });
              
              return {
                name,
                result: {
                  found: true,
                  zoneId: props.zoneId,
                  zoneName: props.neighbourhoodName || props.zoneId?.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()),
                  typology: props.typologyLabel,
                  primaryHazard: props.primaryHazard,
                  interventionType: props.interventionType,
                  povertyRate: props.povertyRate,
                  priorityScore: props.priorityScore,
                  riskScores: {
                    flood: props.meanFlood,
                    heat: props.meanHeat,
                    landslide: props.meanLandslide,
                  },
                  // Catalog flood + heat breakdown (poa_<haz>_* H×E×V) so the agent can explain WHY
                  // a zone is prioritized (e.g. high exposure, moderate hazard). Risk is the
                  // validated H×E×V composite; ranks are scale-free across zones. See playbook.
                  floodBreakdown: {
                    hazard: props.meanFloodHazard,
                    exposure: props.meanFloodExposure,
                    vulnerability: props.meanFloodVulnerability,
                    risk: props.meanFloodRisk ?? props.meanFlood,
                  },
                  heatBreakdown: {
                    hazard: props.meanHeatHazard,
                    exposure: props.meanHeatExposure,
                    vulnerability: props.meanHeatVulnerability,
                    risk: props.meanHeatRisk ?? props.meanHeat,
                  },
                  landslideBreakdown: {
                    hazard: props.meanLandslideHazard,
                    exposure: props.meanLandslideExposure,
                    vulnerability: props.meanLandslideVulnerability,
                    risk: props.meanLandslideRisk ?? props.meanLandslide,
                  },
                  // Landslide-prone TERRAIN — official: ≥ 10% of the bairro in SGB's
                  // Média/Alta mass-movement susceptibility (not our index).
                  landslideProne: !!props.landslideSusceptible,
                  // The OFFICIAL basis of the typology and the compatible categories:
                  // share of the bairro's area in SGB's classes (flood, landslide) and
                  // in the climate plan's two top heat classes. Everything under
                  // riskScores / *Breakdown / riskRanks / riskPercentiles is the OEF
                  // estimate and only orders the list.
                  officialHazard: props.sgbFloodAltaShare == null ? undefined : {
                    flood: { flagged: !!props.floodSusceptible, shareOfArea: props.sgbFloodAltaShare, source: 'SGB flood susceptibility, class Alta', reachedByGuaibaMay2024ShareOfArea: props.guaiba2024Share, flaggedBy: props.floodFlagBasis ?? undefined },
                    landslide: { flagged: !!props.landslideSusceptible, shareOfArea: props.sgbLandslideShare, source: 'SGB mass-movement susceptibility, classes Média + Alta' },
                    heat: { flagged: !!props.heatHigh, shareOfArea: props.heatHighShare, source: 'Climate plan (PLAC/ARVC) heat hazard 2050, two top classes' },
                  },
                  riskRanks: {
                    flood: props.floodRank,
                    heat: props.heatRank,
                    landslide: props.landslideRank,
                  },
                  // Comparable cross-hazard display: within-city percentile (0–100) + band per
                  // hazard. Use these for narrative ("High flood, 78th pct vs PoA") instead of the
                  // raw catalog % (flood H×E×V reads trivially low). See shared/risk-display.ts.
                  riskPercentiles: (['flood', 'heat', 'landslide'] as HazardKey[]).reduce((acc, hz) => {
                    const pct = hazardPercentile(props, hz);
                    acc[hz] = { percentile: pct, band: riskBand(pct).label, anchor: riskAnchor(props, hz) };
                    return acc;
                  }, {} as Record<HazardKey, { percentile: number; band: string; anchor: string }>),
                  riskScale: 'Percentiles are an OEF estimate, relative to other Porto Alegre neighborhoods (0–100). Which hazards the neighborhood carries is official: see officialHazard (SGB for flood and landslide, the climate plan for heat).',
                  compatibleCategories,
                  message: `Location is in ${props.neighbourhoodName || props.zoneId} (${props.typologyLabel}). Compatible intervention types: ${compatibleCategories.map(c => c.name).join(', ')}. Use add_intervention_site to propose adding this site with your chosen intervention type.`,
                },
              };
            }
          }
        }
        
        return {
          name,
          result: {
            found: false,
            message: `The coordinates (${lat}, ${lng}) are not within any intervention zone. The location may be outside the study area.`,
          },
        };
      }
      
      case "add_intervention_site": {
        console.log('🔧 add_intervention_site called with args:', JSON.stringify(args));
        
        const { zoneId, siteName, interventionType, category, lat, lng, areaHa, osmId, zoneRiskLevels } = args as {
          zoneId: string;
          siteName: string;
          interventionType: string;
          category: string;
          lat: number;
          lng: number;
          areaHa: number;
          osmId: string;
          zoneRiskLevels?: { flood: number; heat: number; landslide: number };
        };
        if (!zoneId || !siteName || !Number.isFinite(lat) || !Number.isFinite(lng)) {
          return { name, result: null, error: 'add_intervention_site needs zoneId, siteName, lat and lng' };
        }
        
        console.log(`📍 Adding site: ${siteName} to ${zoneId} as ${interventionType} (${category})`);
        
        // Intervention cost and impact lookup table
        const INTERVENTION_DATA: Record<string, { costPerHa: { min: number; max: number }; impacts: { flood: string; heat: string; landslide: string } }> = {
          'Floodable Park / Detention Basin': { costPerHa: { min: 50000, max: 300000 }, impacts: { flood: 'high', heat: 'medium', landslide: 'low' } },
          'Sponge Square / Plaza': { costPerHa: { min: 800000, max: 2500000 }, impacts: { flood: 'medium', heat: 'medium', landslide: 'low' } },
          'Multi-use Retention Yard': { costPerHa: { min: 400000, max: 1500000 }, impacts: { flood: 'medium-high', heat: 'medium', landslide: 'low' } },
          'Detention & Infiltration Field': { costPerHa: { min: 60000, max: 200000 }, impacts: { flood: 'medium', heat: 'low-medium', landslide: 'low' } },
          'Constructed Wetland': { costPerHa: { min: 30000, max: 120000 }, impacts: { flood: 'high', heat: 'medium', landslide: 'low' } },
          'Permeable Street Retrofit': { costPerHa: { min: 500000, max: 1500000 }, impacts: { flood: 'low-medium', heat: 'low', landslide: 'low' } },
          'Tree Canopy Corridor': { costPerHa: { min: 100000, max: 300000 }, impacts: { flood: 'low-medium', heat: 'high', landslide: 'low' } },
          'Shade & Cooling Retrofit': { costPerHa: { min: 500000, max: 2000000 }, impacts: { flood: 'low', heat: 'medium-high', landslide: 'low' } },
          'Cooling Campus': { costPerHa: { min: 30000, max: 150000 }, impacts: { flood: 'low-medium', heat: 'high', landslide: 'low' } },
          'Green Roof Network': { costPerHa: { min: 1000000, max: 3000000 }, impacts: { flood: 'medium', heat: 'high', landslide: 'low' } },
          'Cool Pavement Program': { costPerHa: { min: 200000, max: 500000 }, impacts: { flood: 'low', heat: 'medium', landslide: 'low' } },
          'Terraced Green Buffer': { costPerHa: { min: 80000, max: 250000 }, impacts: { flood: 'medium', heat: 'medium', landslide: 'high' } },
          'Slope Forest Belt': { costPerHa: { min: 15000, max: 60000 }, impacts: { flood: 'medium', heat: 'medium', landslide: 'high' } },
          'Retention Terrace System': { costPerHa: { min: 100000, max: 400000 }, impacts: { flood: 'high', heat: 'low', landslide: 'high' } },
          'Bio-engineered Slope': { costPerHa: { min: 200000, max: 600000 }, impacts: { flood: 'medium', heat: 'low', landslide: 'high' } },
          'Linear Green Infrastructure': { costPerHa: { min: 80000, max: 300000 }, impacts: { flood: 'medium', heat: 'medium', landslide: 'medium' } },
          'Resilient Green Corridor': { costPerHa: { min: 100000, max: 400000 }, impacts: { flood: 'medium-high', heat: 'medium-high', landslide: 'medium' } },
          'Urban Food Forest': { costPerHa: { min: 50000, max: 200000 }, impacts: { flood: 'medium', heat: 'high', landslide: 'medium' } },
        };
        
        // Get intervention data or use defaults
        const interventionData = INTERVENTION_DATA[interventionType] || {
          costPerHa: { min: 50000, max: 200000 },
          impacts: { flood: 'medium', heat: 'medium', landslide: 'low' }
        };

        // The portfolio entry, in the shape the Site Explorer page reads
        // (server/services/interventionSitePatch.ts).
        const intervention = buildInterventionSite(
          { zoneId, siteName, interventionType, interventionId: (args as any).interventionId || undefined, category, lat, lng, areaHa, osmId: osmId || undefined },
          interventionData,
        );

        // Create a patch for user approval
        const projectId = context.projectId || 'sample-porto-alegre-project';
        
        try {
          // Import storage to create patch directly (avoid HTTP fetch issues)
          const { storage } = await import('../storage');
          
          // Create a pending patch that user must approve
          const patch = await storage.createPatch({
            projectId,
            blockType: 'site_explorer',
            // One path per SITE: a second site in the same zone is its own patch.
            fieldPath: interventionSitePath(zoneId, intervention.assetId),
            operation: 'set',
            value: intervention as any,
            status: 'pending',
            proposedBy: 'agent',
          });
          
          const patchId = patch.id;
          
          console.log(`📝 Created patch for intervention site: ${siteName} in ${zoneId}, patchId: ${patchId}`);
          
          return {
            name,
            result: {
              success: true,
              patchId,
              intervention,
              zoneId,
              message: `I've prepared to add "${siteName}" as a ${interventionType} to ${zoneId.includes('zone_') ? 'Zone ' + zoneId.replace('zone_', '') : zoneId.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())}. Please approve or reject this change.`,
              requiresApproval: true,
            },
          };
        } catch (error) {
          console.error('Failed to create patch:', error);
          return {
            name,
            result: null,
            error: `Failed to propose intervention site: ${error instanceof Error ? error.message : 'Unknown error'}`,
          };
        }
      }

      case "select_funder": {
        const { fundId, funderType } = args as { fundId: string; funderType: 'preparation' | 'implementation' };
        
        const fs = await import('fs/promises');
        const path = await import('path');
        const fundsPath = path.join(process.cwd(), 'client', 'public', 'sample-data', 'climate-funds.json');
        
        let fundsData: any;
        try {
          const fundsJson = await fs.readFile(fundsPath, 'utf-8');
          fundsData = JSON.parse(fundsJson);
        } catch (error) {
          return {
            name,
            result: null,
            error: 'Could not load funds data. This feature is only available for the sample project.',
          };
        }
        
        const fund = fundsData.funds?.find((f: any) => f.id === fundId);
        if (!fund) {
          const availableFunds = fundsData.funds?.map((f: any) => `${f.id} (${f.name})`).join(', ');
          return {
            name,
            result: null,
            error: `Fund "${fundId}" not found. Available funds: ${availableFunds}`,
          };
        }
        
        // Get current funder_selection block to access questionnaire answers
        const block = await storage.getInfoBlock(projectId, 'funder_selection');
        const blockData = (block?.blockStateJson as any) || {};
        const questionnaire = blockData.questionnaire || {};
        
        // Build targetFunder data with computed reasons and gaps
        const whyFitReasons: string[] = [];
        const gapChecklist: Array<{ id: string; category: string; text: string; priority: string }> = [];
        
        // Compute fit reasons based on questionnaire answers
        if (questionnaire.sectors?.includes('nature_based') && fund.prioritySectors?.includes('nature_based_solutions')) {
          whyFitReasons.push('Sector alignment with nature-based solutions');
        }
        if (questionnaire.fundingReceiver && fund.eligibleBorrowers?.includes(questionnaire.fundingReceiver)) {
          whyFitReasons.push(`Eligible borrower type: ${questionnaire.fundingReceiver.replace(/_/g, ' ')}`);
        }
        if (fund.category === 'multilateral') {
          whyFitReasons.push('MDB anchor provides concessional terms and technical support');
        }
        if (fund.instrumentType === 'grant') {
          whyFitReasons.push('Grant structure fits public-good project nature');
        }
        if (fund.supportsPreparation && funderType === 'preparation') {
          whyFitReasons.push('Supports project preparation phase');
        }
        if (whyFitReasons.length === 0) {
          whyFitReasons.push(`Selected fund: ${fund.name}`);
        }
        
        // Compute gap checklist based on fund requirements
        if (fund.requiresFeasibility && !questionnaire.existingElements?.includes('assessments')) {
          gapChecklist.push({
            id: 'feasibility-study',
            category: 'feasibility',
            text: 'Complete a feasibility study',
            priority: 'high',
          });
        }
        if (fund.requiresSovereignGuarantee && questionnaire.nationalApproval !== 'yes') {
          gapChecklist.push({
            id: 'sovereign-approval',
            category: 'sovereign',
            text: 'Obtain federal/sovereign approval',
            priority: 'high',
          });
        }
        
        const targetFunderData = {
          fundId: fund.id,
          fundName: fund.name,
          institution: fund.institution,
          instrumentType: fund.instrumentType || fund.instrumentLabel || 'unknown',
          whyFitReasons,
          gapChecklist,
          confidence: gapChecklist.length === 0 ? 'high' : (gapChecklist.length <= 2 ? 'medium' : 'low'),
        };
        
        // Create patches for funder selection (3 patches: targetFunders, shortlistedFunds, fundingPlan.selectedFunderNow/Next)
        const patches: any[] = [];
        
        // Patch 1: Update targetFunders
        const targetFundersPatch = await storage.createPatch({
          projectId,
          blockType: 'funder_selection',
          fieldPath: 'targetFunders',
          operation: 'set',
          value: [targetFunderData] as any,
          status: 'pending',
          proposedBy: 'agent',
        });
        patches.push({ id: targetFundersPatch.id, field: 'targetFunders', value: [targetFunderData] });
        
        // Patch 3: Update shortlistedFunds to include the selected fund
        const shortlistedFundsPatch = await storage.createPatch({
          projectId,
          blockType: 'funder_selection',
          fieldPath: 'shortlistedFunds',
          operation: 'set',
          value: [fundId] as any,
          status: 'pending',
          proposedBy: 'agent',
        });
        patches.push({ id: shortlistedFundsPatch.id, field: 'shortlistedFunds', value: [fundId] });
        
        // Patch 4 & 5: Update fundingPlan with selectedFunderNow/Next based on funderType
        if (funderType === 'preparation') {
          const selectedFunderNowPatch = await storage.createPatch({
            projectId,
            blockType: 'funder_selection',
            fieldPath: 'fundingPlan.selectedFunderNow',
            operation: 'set',
            value: fundId as any,
            status: 'pending',
            proposedBy: 'agent',
          });
          patches.push({ id: selectedFunderNowPatch.id, field: 'fundingPlan.selectedFunderNow', value: fundId });
        } else {
          const selectedFunderNextPatch = await storage.createPatch({
            projectId,
            blockType: 'funder_selection',
            fieldPath: 'fundingPlan.selectedFunderNext',
            operation: 'set',
            value: fundId as any,
            status: 'pending',
            proposedBy: 'agent',
          });
          patches.push({ id: selectedFunderNextPatch.id, field: 'fundingPlan.selectedFunderNext', value: fundId });
        }
        
        console.log(`📝 Created ${patches.length} patches for funder selection: ${fund.name}`);
        
        return {
          name,
          result: {
            success: true,
            patches,
            fund: {
              id: fund.id,
              name: fund.name,
              institution: fund.institution,
              instrumentType: fund.instrumentType,
            },
            funderType,
            message: `I've proposed changing your ${funderType} funder to ${fund.name} (${fund.institution}). This creates ${patches.length} related updates. Please approve or reject these changes.`,
            requiresApproval: true,
          },
        };
      }

      case "regenerate_kpis": {
        const { reason } = args as { reason: string };
        
        const impactBlock = await storage.getInfoBlock(projectId, 'impact_model');
        const impactData = (impactBlock?.blockStateJson as any) || {};
        
        const siteBlock = await storage.getInfoBlock(projectId, 'site_explorer');
        const siteData = (siteBlock?.blockStateJson as any) || {};
        const selectedZones = siteData.selectedZones || [];
        
        if (selectedZones.length === 0) {
          return {
            name,
            result: null,
            error: 'No zones selected in Site Explorer. The user needs to select intervention zones before KPIs can be quantified.',
          };
        }
        
        const interventionBundles = impactData.interventionBundles || [];
        const enabledBundles = interventionBundles.filter((b: any) => b.enabled);
        if (enabledBundles.length === 0) {
          return {
            name,
            result: null,
            error: 'No intervention bundles are enabled in the Impact Model setup step. The user needs to enable at least one bundle.',
          };
        }
        
        const funderBlock = await storage.getInfoBlock(projectId, 'funder_selection');
        const funderData = (funderBlock?.blockStateJson as any) || {};
        const funderPathway = funderData.pathway || {};
        
        const project = await storage.getProject(projectId);
        
        console.log(`🤖 Agent regenerate_kpis: ${reason}`);
        
        const result = await generateQuantifiedImpacts({
          projectId,
          selectedZones,
          interventionBundles,
          funderPathway,
          projectName: project?.actionName,
          cityName: 'Porto Alegre',
        });
        
        const updatedState = {
          ...impactData,
          quantifiedImpacts: result,
        };
        
        await storage.upsertInfoBlock(projectId, 'impact_model', {
          projectId,
          blockType: 'impact_model',
          status: 'DRAFT',
          blockStateJson: updatedState,
        });
        
        const kpiCount = result.impactGroups?.reduce((sum: number, g: any) => sum + (g.kpis?.length || 0), 0) || 0;
        
        return {
          name,
          result: {
            success: true,
            impactGroupCount: result.impactGroups?.length || 0,
            kpiCount,
            coBenefitCount: result.coBenefits?.length || 0,
            mrvIndicatorCount: result.mrvIndicators?.length || 0,
            evidenceChunksUsed: result.evidenceContext?.chunksUsed || 0,
            message: `Successfully regenerated KPIs: ${kpiCount} indicators across ${result.impactGroups?.length || 0} impact groups, grounded in ${result.evidenceContext?.chunksUsed || 0} evidence sources. The user should refresh the Impact Model page to see updated results.`,
          },
        };
      }

      case "regenerate_narrative": {
        const { lens, customInstructions, reason } = args as { 
          lens: string; 
          customInstructions?: string; 
          reason: string;
        };
        
        const impactBlock = await storage.getInfoBlock(projectId, 'impact_model');
        const impactData = (impactBlock?.blockStateJson as any) || {};
        
        if (!impactData.quantifiedImpacts) {
          return {
            name,
            result: null,
            error: 'No quantified impacts exist yet. Use regenerate_kpis first, or ask the user to run quantification from Step 2 of the Impact Model.',
          };
        }
        
        const siteBlock = await storage.getInfoBlock(projectId, 'site_explorer');
        const siteData = (siteBlock?.blockStateJson as any) || {};
        const selectedZones = siteData.selectedZones || [];
        
        const interventionBundles = impactData.interventionBundles || [];
        
        const funderBlock = await storage.getInfoBlock(projectId, 'funder_selection');
        const funderData = (funderBlock?.blockStateJson as any) || {};
        const funderPathway = funderData.pathway || {};
        
        const project = await storage.getProject(projectId);
        
        console.log(`🤖 Agent regenerate_narrative: lens=${lens}, reason=${reason}${customInstructions ? `, instructions=${customInstructions}` : ''}`);
        
        const result = await generateNarrativeFromKPIs({
          quantifiedImpacts: impactData.quantifiedImpacts,
          selectedZones,
          interventionBundles,
          funderPathway,
          projectName: project?.actionName,
          cityName: 'Porto Alegre',
          projectId,
          lens: (lens !== 'neutral' ? lens : undefined) as 'neutral' | 'climate' | 'social' | 'financial' | 'institutional' | undefined,
          lensInstructions: customInstructions,
        });
        
        const updatedNarrativeCache = { ...(impactData.narrativeCache || {}) };
        if (lens === 'neutral' || !lens) {
          updatedNarrativeCache.base = result.narrativeBlocks;
        } else {
          updatedNarrativeCache.lensVariants = {
            ...(updatedNarrativeCache.lensVariants || {}),
            [lens]: result.narrativeBlocks,
          };
        }
        
        const updatedState = {
          ...impactData,
          narrativeCache: updatedNarrativeCache,
          downstreamSignals: result.downstreamSignals || impactData.downstreamSignals,
          selectedLens: lens || 'neutral',
        };
        
        await storage.upsertInfoBlock(projectId, 'impact_model', {
          projectId,
          blockType: 'impact_model',
          status: 'DRAFT',
          blockStateJson: updatedState,
        });
        
        return {
          name,
          result: {
            success: true,
            lens,
            narrativeBlockCount: result.narrativeBlocks?.length || 0,
            message: `Successfully generated ${lens !== 'neutral' ? lens + ' lens' : 'neutral'} narrative with ${result.narrativeBlocks?.length || 0} blocks. The updated content will appear in the Impact Model page.`,
          },
        };
      }

      case "regenerate_block": {
        const { blockId, lens, customInstructions, reason } = args as {
          blockId: string;
          lens: string;
          customInstructions: string;
          reason: string;
        };

        const impactBlock = await storage.getInfoBlock(projectId, 'impact_model');
        const impactData = (impactBlock?.blockStateJson as any) || {};
        const narrativeCache = impactData.narrativeCache || {};
        
        const isLensVariant = lens && lens !== 'neutral';
        const blocks = isLensVariant
          ? (narrativeCache.lensVariants?.[lens] || [])
          : (narrativeCache.base || []);
        
        const targetBlock = blocks.find((b: any) => b.id === blockId);
        if (!targetBlock) {
          return {
            name,
            result: null,
            error: `Block "${blockId}" not found in ${isLensVariant ? lens + ' lens' : 'base'} narrative. Available blocks: ${blocks.map((b: any) => b.id).join(', ')}`,
          };
        }

        console.log(`🔄 Agent regenerate_block: blockId=${blockId}, lens=${lens}, reason=${reason}`);

        const result = await regenerateBlock({
          block: targetBlock,
          customPrompt: customInstructions,
          projectContext: {
            cityName: 'Porto Alegre',
            hazards: impactData.interventionBundles?.filter((b: any) => b.enabled).map((b: any) => b.hazardType) || [],
            interventions: impactData.interventionBundles?.filter((b: any) => b.enabled).map((b: any) => b.name) || [],
          },
        });

        const updatedBlocks = blocks.map((b: any) => b.id === blockId ? { ...result, id: blockId, userEdited: true } : b);
        const updatedNarrativeCache = { ...narrativeCache };
        if (isLensVariant) {
          updatedNarrativeCache.lensVariants = {
            ...(updatedNarrativeCache.lensVariants || {}),
            [lens]: updatedBlocks,
          };
        } else {
          updatedNarrativeCache.base = updatedBlocks;
        }

        const updatedState = {
          ...impactData,
          narrativeCache: updatedNarrativeCache,
        };

        await storage.upsertInfoBlock(projectId, 'impact_model', {
          projectId,
          blockType: 'impact_model',
          status: 'DRAFT',
          blockStateJson: updatedState,
        });

        return {
          name,
          result: {
            success: true,
            blockId,
            blockTitle: targetBlock.title,
            lens,
            suggestConflictCheck: true,
            message: `Successfully regenerated the "${targetBlock.title}" block${isLensVariant ? ` (${lens} lens)` : ''}. The updated content will appear in the Impact Model page.\n\nSince this block was changed, other sections may now be inconsistent. Would you like me to check?\n\n[ACTION_BUTTON:regenerate_affected|Check & Update Affected Sections|{"lens":"${lens}","reason":"Block '${targetBlock.title}' was regenerated, checking for downstream inconsistencies"}]`,
          },
        };
      }

      case "regenerate_affected_blocks": {
        const { lens, reason } = args as { lens: string; reason: string };

        const impactBlock = await storage.getInfoBlock(projectId, 'impact_model');
        const impactData = (impactBlock?.blockStateJson as any) || {};
        const narrativeCache = impactData.narrativeCache || {};
        
        const isLensVariant = lens && lens !== 'neutral';
        const blocks = isLensVariant
          ? (narrativeCache.lensVariants?.[lens] || [])
          : (narrativeCache.base || []);

        const editedCount = blocks.filter((b: any) => b.userEdited).length;
        if (editedCount === 0) {
          return {
            name,
            result: {
              success: false,
              message: "No blocks have been manually edited. Edit some blocks first, then use this tool to update the rest.",
            },
          };
        }

        console.log(`🔄 Agent regenerate_affected_blocks: lens=${lens}, edited=${editedCount}, reason=${reason}`);

        const siteBlock = await storage.getInfoBlock(projectId, 'site_explorer');
        const siteData = (siteBlock?.blockStateJson as any) || {};
        const funderBlock = await storage.getInfoBlock(projectId, 'funder_selection');
        const funderData = (funderBlock?.blockStateJson as any) || {};

        const result = await regenerateAffectedBlocks({
          allBlocks: blocks,
          selectedZones: siteData.selectedZones || [],
          interventionBundles: impactData.interventionBundles || [],
          funderPathway: funderData.funderPathway || { primary: 'general' },
          projectName: 'Urban Climate Resilience Initiative',
          cityName: 'Porto Alegre',
          projectId,
          lens,
        });

        if (result.affectedBlockIds.length === 0) {
          return {
            name,
            result: {
              success: true,
              affectedCount: 0,
              message: "All blocks are already consistent with your edits. No regeneration needed!",
            },
          };
        }

        const updatedNarrativeCache = { ...narrativeCache };
        if (isLensVariant) {
          updatedNarrativeCache.lensVariants = {
            ...(updatedNarrativeCache.lensVariants || {}),
            [lens]: result.updatedBlocks,
          };
        } else {
          updatedNarrativeCache.base = result.updatedBlocks;
        }

        const updatedState = {
          ...impactData,
          narrativeCache: updatedNarrativeCache,
        };

        await storage.upsertInfoBlock(projectId, 'impact_model', {
          projectId,
          blockType: 'impact_model',
          status: 'DRAFT',
          blockStateJson: updatedState,
        });

        const affectedNames = result.affectedBlockIds.map(id => {
          const b = blocks.find((bl: any) => bl.id === id);
          return b ? `"${b.title}"` : id;
        });

        return {
          name,
          result: {
            success: true,
            affectedCount: result.affectedBlockIds.length,
            affectedBlocks: affectedNames,
            conflictSummary: result.conflictSummary,
            reasons: result.reasons,
            message: `Regenerated ${result.affectedBlockIds.length} blocks that were affected by your edits: ${affectedNames.join(', ')}. ${result.conflictSummary}`,
          },
        };
      }

      default:
        return {
          name,
          result: null,
          error: `Unknown tool: ${name}`,
        };
    }
  } catch (error) {
    console.error(`Tool execution error (${name}):`, error);
    return {
      name,
      result: null,
      error: error instanceof Error ? error.message : "Tool execution failed",
    };
  }
}

function getNestedValue(obj: any, path: string): unknown {
  const parts = path.split(".");
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    current = current[part];
  }
  return current;
}

function buildSystemPrompt(context: AgentContext): string {
  let prompt = SYSTEM_PROMPT;
  
  if (context.currentPage || context.pageGoal || context.currentStep !== undefined || context.pageContext) {
    prompt += '\n\n## Current Context';
    if (context.currentPage) {
      prompt += `\nThe user is currently on the **${context.currentPage}** page.`;
    }
    
    // Use pageContext for detailed step information
    if (context.pageContext) {
      const pc = context.pageContext;
      if (pc.currentStep && pc.stepNumber !== undefined && pc.totalSteps !== undefined) {
        prompt += `\nThey are on step ${pc.stepNumber + 1} of ${pc.totalSteps}: **${pc.currentStep}**.`;
      } else if (pc.currentStep) {
        prompt += `\nThey are on step: **${pc.currentStep}**.`;
      } else if (pc.stepNumber !== undefined) {
        prompt += ` They are on step ${pc.stepNumber + 1} of the wizard.`;
      }
      if (pc.viewState) {
        prompt += `\nView state: ${pc.viewState}.`;
      }
      if (pc.additionalInfo && Object.keys(pc.additionalInfo).length > 0) {
        const editingBlock = pc.additionalInfo.editingBlock as any;
        if (editingBlock) {
          prompt += `\n\n⚠️ **BLOCK EDITING MODE ACTIVE** — You are editing block "${editingBlock.title || editingBlock.id}" (index: ${editingBlock.index}, lens: ${editingBlock.lens || 'neutral'}). ALL user messages are about editing THIS block. Do NOT interpret them as project-level changes.`;
        }
        const otherEntries = Object.entries(pc.additionalInfo)
          .filter(([k, v]) => k !== 'editingBlock' && v !== null && v !== undefined)
          .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
          .join(', ');
        if (otherEntries) {
          prompt += `\nContext details: ${otherEntries}`;
        }
      }
    } else if (context.currentStep !== undefined) {
      prompt += ` They are on step ${context.currentStep + 1} of the wizard.`;
    }
    
    if (context.pageGoal) {
      prompt += `\n\n**Your goal on this page**: ${context.pageGoal}`;
    }
    prompt += '\n\nFocus your assistance on the specific context and goals of this page. Be proactive in helping them complete the current step or module.';
  }
  
  return prompt;
}

export async function* streamAgentResponse(
  context: AgentContext,
  userMessage: string
): AsyncGenerator<{
  type: "text" | "tool_call" | "tool_result" | "done" | "error";
  content?: string;
  toolCall?: ToolCall;
  toolResult?: ToolResult;
  error?: string;
}> {
  const { conversationHistory, projectId } = context;

  let messages: Message[] = [
    { role: "system", content: buildSystemPrompt(context) },
    ...conversationHistory,
    { role: "user", content: userMessage },
  ];

  const tools = AGENT_TOOLS.map(tool => ({
    type: "function" as const,
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters as { [key: string]: unknown },
    strict: true,
  }));

  let maxIterations = 5;
  let fullText = "";

  try {
    while (maxIterations > 0) {
      maxIterations--;

      const effort = context.reasoningEffort || "low";
      const response = await openai.responses.create({
        model: "gpt-5.2",
        input: messages.map(m => ({ role: m.role, content: m.content })) as any,
        max_output_tokens: 4096,
        reasoning: { effort: effort as any },
        tools,
      });

      const output = response.output || [];
      let hasFunctionCall = false;

      for (const item of output as any[]) {
        if (item.type === "message") {
          for (const part of item.content || []) {
            if (part.type === "output_text") {
              fullText += part.text;
              yield { type: "text", content: part.text };
            }
          }
        } else if (item.type === "function_call") {
          hasFunctionCall = true;
          const toolCall: ToolCall = {
            name: item.name,
            arguments: JSON.parse(item.arguments || "{}"),
          };
          
          yield { type: "tool_call", toolCall };

          const result = await executeAgentTool(context, toolCall);
          yield { type: "tool_result", toolResult: result };

          messages.push({
            role: "assistant",
            content: `[Called tool: ${toolCall.name}]`,
          });
          messages.push({
            role: "user",
            content: `Tool result for ${toolCall.name}: ${JSON.stringify(result.result)}`,
          });
        }
      }

      if (!hasFunctionCall) {
        break;
      }
    }

    yield { type: "done", content: fullText };
  } catch (error) {
    console.error("Agent stream error:", error);
    yield { 
      type: "error", 
      error: error instanceof Error ? error.message : "Agent response failed" 
    };
  }
}

export async function getAgentResponse(
  context: AgentContext,
  userMessage: string
): Promise<string> {
  const { conversationHistory } = context;

  const messages: Message[] = [
    { role: "system", content: buildSystemPrompt(context) },
    ...conversationHistory,
    { role: "user", content: userMessage },
  ];

  const response = await openai.responses.create({
    model: "gpt-5.2",
    input: messages.map(m => ({ role: m.role, content: m.content })) as any,
    max_output_tokens: 4096,
    reasoning: { effort: "low" as any },
    tools: AGENT_TOOLS.map(tool => ({
      type: "function" as const,
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters as { [key: string]: unknown },
      strict: true,
    })),
  });

  const output = response.output || [];
  let responseText = "";
  
  for (const item of output as any[]) {
    if (item.type === "message") {
      for (const part of item.content || []) {
        if (part.type === "output_text") {
          responseText += part.text;
        }
      }
    } else if (item.type === "function_call") {
      const toolCall: ToolCall = {
        name: item.name,
        arguments: JSON.parse(item.arguments || "{}"),
      };
      const result = await executeAgentTool(context, toolCall);
      responseText += `\n[Tool: ${toolCall.name}]\n${JSON.stringify(result.result, null, 2)}\n`;
    }
  }

  return responseText;
}

/**
 * One or two sentences from the model about a recipe result the user ALREADY
 * sees (the chips' path: the tool ran without the model, the template is on
 * screen). Garnish, never the answer: null on any failure, and the caller shows
 * nothing in that case.
 *
 * ⚠️ No cap here on purpose (shared/model-pass-budgets.ts: a cap is written
 * beside a measurement, and this has none yet — the local environment has no
 * model key). Nothing waits on it: the chat stops listening after its own
 * patience (client/src/legacy/components/agent/explorerChat.tsx) and the
 * template stays. The log line below is the measurement to collect.
 */
export async function narrateExplorerResult(result: ExplorerRecipeResult, lang: "pt" | "en", question?: string): Promise<string | null> {
  const started = Date.now();
  // The numbers the model may use — and nothing else.
  const facts =
    result.type === "rank"
      ? { rule: result.narration[lang], considered: result.considered, qualified: result.qualified, places: result.rows.map(r => ({ rank: r.rank, name: r.name, neighbourhood: r.bairro, residentsNearby: r.residentsNearby, withinM: r.radiusM, class: r.label[lang], belowTopClass: !!r.belowTopClass })) }
      : result.type === "proposal"
        ? { place: result.proposal.siteName, neighbourhood: result.proposal.bairro, readings: result.proposal.readings.map(r => ({ hazard: r.hazard, word: lang === "pt" ? r.pt : r.en, source: r.source })), because: result.proposal.because[lang], proposed: result.proposal.intervention?.name ?? null }
        : { map: result.title[lang], caption: result.narration[lang] };
  try {
    const response = await openai.responses.create({
      model: "gpt-5.2",
      max_output_tokens: 400,
      reasoning: { effort: "none" as any },
      input: [
        {
          role: "system",
          content:
            `You add ONE or TWO short sentences to a result a room of people is already looking at on a map and as a card. ` +
            `Write in ${lang === "pt" ? "Brazilian Portuguese" : "English"}, plain words, no markdown, no list, no greeting. ` +
            `Say what stands out or what is worth looking at next. ` +
            `Use ONLY the facts given: never add a number, a place, a hazard level or a cause that is not in them. ` +
            `Hazard here is official data (SGB for flood and landslide, the city's climate plan for heat); there is no combined score — never call anything a score. ` +
            `Do not repeat the rule or the list. If there is nothing worth adding, answer with an empty string.`,
        },
        { role: "user", content: `${question ? `They asked: ${question}
` : ""}Facts: ${JSON.stringify(facts)}` },
      ],
    });
    let text = "";
    for (const item of (response.output || []) as any[]) {
      if (item.type === "message") for (const part of item.content || []) if (part.type === "output_text") text += part.text;
    }
    text = text.trim();
    console.log(`[explorer-narrate] ${result.type} ok in ${Date.now() - started}ms (${text.length} chars)`);
    return text || null;
  } catch (error) {
    console.warn(`[explorer-narrate] ${result.type} failed after ${Date.now() - started}ms:`, error instanceof Error ? error.message : error);
    return null;
  }
}

export { AGENT_TOOLS, SYSTEM_PROMPT };
