import { LinearError } from './linear-graphql-errors'

export type LinearConnectionPage<TNode> = {
  nodes: TNode[]
  pageInfo: { hasNextPage: boolean; endCursor?: string | null }
  fetchNext: () => Promise<LinearConnectionPage<TNode>>
}

export type RawConnection<TNode> = {
  nodes: TNode[]
  pageInfo: { hasNextPage: boolean; endCursor?: string | null }
}

/** Keep SDK-style cumulative nodes while refusing connections whose cursor cannot advance. */
export function makeConnectionPage<TNode>(
  initial: RawConnection<TNode>,
  loadNext: (after: string) => Promise<RawConnection<TNode>>
): LinearConnectionPage<TNode> {
  const requested = new Set<string>()
  const assertProgress = (connection: RawConnection<TNode>, after?: string): void => {
    const { hasNextPage, endCursor } = connection.pageInfo
    if (hasNextPage && (!endCursor || endCursor === after || requested.has(endCursor))) {
      throw new LinearError(
        'Linear pagination did not provide a new cursor; this connection is incomplete.'
      )
    }
  }
  assertProgress(initial)
  const page: LinearConnectionPage<TNode> = {
    nodes: [...initial.nodes],
    pageInfo: { ...initial.pageInfo },
    async fetchNext() {
      if (!page.pageInfo.hasNextPage) {
        return page
      }
      assertProgress(page)
      const after = page.pageInfo.endCursor!
      const next = await loadNext(after)
      // Validate before changing the shared page so a failed continuation keeps its last good data.
      assertProgress(next, after)
      requested.add(after)
      page.nodes.push(...next.nodes)
      page.pageInfo = { ...next.pageInfo }
      return page
    }
  }
  return page
}
