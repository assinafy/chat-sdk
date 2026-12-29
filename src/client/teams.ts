import { withQuery, type HttpClient } from "./http.js";
import { idempotencyHeaders } from "./internal.js";
import type { CreateTeamInput, IdempotencyOptions, Team, TeamCredentialReach, UpdateTeamCredentialsInput } from "./types.js";

const paths = {
  collection: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/teams`,
  item: (accountId: string, teamId: string) =>
    `${paths.collection(accountId)}/${encodeURIComponent(teamId)}`,
  credentials: (accountId: string, userId: string) =>
    `/accounts/${encodeURIComponent(accountId)}/members/${encodeURIComponent(userId)}/credentials`,
};

/** Workspace teams. Only owners can change teams or inspect member permissions. */
export class TeamsResource {
  constructor(private readonly http: HttpClient) {}

  /** List teams alphabetically. OAuth applications need teams:read. */
  list(accountId: string): Promise<Team[]> {
    return this.http.get(paths.collection(accountId));
  }

  /** Create a team. Visibility defaults to team. OAuth writes require teams:write. A key makes a manual retry return the original. */
  async create(accountId: string, { name, visibility }: CreateTeamInput, options: IdempotencyOptions = {}): Promise<Team> {
    return this.http.post(paths.collection(accountId), { name, visibility }, idempotencyHeaders(options));
  }

  /** Change the name or visibility of a team, preserving omitted settings. */
  async update(accountId: string, teamId: string, { name, visibility }: Partial<CreateTeamInput>): Promise<Team> {
    return this.http.put(paths.item(accountId, teamId), { name, visibility });
  }

  /**
   * Delete a team. Omit the destination to refuse deletion of a populated team (409).
   * A destination ID moves its contents first. An empty string makes them workspace-wide.
   */
  remove(accountId: string, teamId: string, destinationTeamId?: string): Promise<{ deleted: boolean }> {
    return this.http.delete(withQuery(paths.item(accountId, teamId), { team_id: destinationTeamId }));
  }

  /** Move all documents, envelopes and templates without changing schedules. Null makes them workspace-wide. */
  move(accountId: string, teamId: string, destinationTeamId: string | null): Promise<{ documents: number; envelopes: number; templates: number }> {
    return this.http.put(`${paths.item(accountId, teamId)}/move`, { team_id: destinationTeamId });
  }

  /** Add workspace members. OAuth callers receive an empty credentials array. */
  addMembers(accountId: string, teamId: string, userIds: string[]): Promise<{ team: Team; credentials: TeamCredentialReach[] }> {
    return this.http.post(`${paths.item(accountId, teamId)}/members`, { user_ids: userIds });
  }

  /** Remove one member from this team and return the updated team. */
  removeMember(accountId: string, teamId: string, userId: string): Promise<Team> {
    return this.http.delete(`${paths.item(accountId, teamId)}/members/${encodeURIComponent(userId)}`);
  }

  /** Read team access for a member's key and active grants. OAuth applications cannot call this. */
  getMemberCredentials(accountId: string, userId: string): Promise<TeamCredentialReach> {
    return this.http.get(paths.credentials(accountId, userId));
  }

  /** Set team access for existing credentials. OAuth applications cannot call this. */
  async updateMemberCredentials(
    accountId: string,
    userId: string,
    { api_key, oauth_grants }: UpdateTeamCredentialsInput,
  ): Promise<TeamCredentialReach> {
    return this.http.put(paths.credentials(accountId, userId), { api_key, oauth_grants });
  }
}
