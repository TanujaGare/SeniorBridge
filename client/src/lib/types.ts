/**
 * Response types for the Campus Intelligence API, derived from the server
 * engines with type-only imports (erased at build time), so the client and
 * server can never drift apart.
 */
import type { CampusGraph, GNode } from '../../../server/services/graph.ts';
import type { ViewerKnowledgeEntry, searchKnowledge } from '../../../server/services/memory.ts';
import type { navigate, rankOpportunitiesFor } from '../../../server/services/navigator.ts';

export type GraphNode = GNode & { connections: number };
export interface GraphSearch { nodes: GraphNode[]; counts: Record<string, number>; edgeCount: number }
export type GraphView = NonNullable<ReturnType<CampusGraph['explore']>>;
export type RelatedNode = GraphView['related'][number];

export type NavigatorResult = NonNullable<ReturnType<typeof navigate>>;
export interface NavigatorResponse { result: NavigatorResult | null; goals?: { id: string; label: string }[] }
export type RankedOpportunity = ReturnType<typeof rankOpportunitiesFor>[number];

export type MemoryEntry = ReturnType<typeof searchKnowledge<ViewerKnowledgeEntry>>[number];
export interface MemoryDetail { entry: ViewerKnowledgeEntry; related: RelatedNode[] }
