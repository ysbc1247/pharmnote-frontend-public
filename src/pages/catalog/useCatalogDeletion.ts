import { useCallback, useEffect, useRef, useState } from 'react'
import { deleteCatalogTarget, getCatalogDeletionPreview } from '../../api/catalogDeletion'
import { ApiError } from '../../api/client'
import type { CatalogDeletionPreviewResponse, CatalogDeletionTargetResponse, DeleteCatalogRequest } from '../../api/generated'
import { useAuth } from '../../auth/authContextState'
import { useCatalogOperation } from './useCatalogOperation'

type Target = CatalogDeletionTargetResponse
type Command = { target: Target; body: DeleteCatalogRequest; key: string }
type Preview = { owner: string; loading: boolean; data: CatalogDeletionPreviewResponse | null; error: string | null }
type Mutation = { owner: string; selection: Target | null; command: Command | null; busy: boolean; error: string | null; needsReview: boolean; accepted: Target | null }
const emptyMutation = (owner: string): Mutation => ({ owner, selection: null, command: null, busy: false, error: null, needsReview: false, accepted: null })
export const deletionTargetId = (target: Target) => target.productVariantId ?? null
export const deletionAllowed = (target: Target | null | undefined) => target?.allowed === true && target.blockers?.length === 0

export function useCatalogDeletion({ productId, variantIds = [], includeProduct = true, enabled, scope, revision, onDeleted }: {
  productId: string
  variantIds?: readonly string[]
  includeProduct?: boolean
  enabled: boolean
  scope: string
  revision: string
  onDeleted: (target: Target) => void | Promise<void>
}) {
  const { session, requestContext, logout } = useAuth()
  const idsKey = JSON.stringify(variantIds)
  const owner = `${requestContext?.tenantSubdomain}:${session?.user.id}:${productId}:${scope}:${enabled}:${includeProduct}:${idsKey}`
  const ownerRef = useRef(owner)
  ownerRef.current = owner
  const querySequence = useRef(0)
  const interaction = useRef({ owner, locked: false })
  const isLocked = useCallback(() => interaction.current.owner === owner && interaction.current.locked, [owner])
  const operation = useCatalogOperation(owner)
  const [preview, setPreview] = useState<Preview>({ owner, loading: enabled, data: null, error: null })
  const [mutation, setMutation] = useState<Mutation>(() => emptyMutation(owner))
  const current = mutation.owner === owner ? mutation : emptyMutation(owner)
  const latestMutation = useRef(current)
  latestMutation.current = current
  const dialogSequence = useRef(0)
  const query = preview.owner === owner ? preview : { owner, loading: enabled, data: null, error: null }
  const locked = current.busy || current.selection !== null || current.command !== null
  interaction.current = { owner, locked }

  const refresh = useCallback(async () => {
    const sequence = ++querySequence.current
    if (!enabled || !requestContext) {
      setPreview({ owner, loading: false, data: null, error: null })
      return null
    }
    setPreview({ owner, loading: true, data: null, error: null })
    try {
      const response = await getCatalogDeletionPreview(requestContext, productId, JSON.parse(idsKey) as string[], includeProduct)
      if (sequence !== querySequence.current || ownerRef.current !== owner) return null
      setPreview({ owner, loading: false, data: response.data, error: null })
      return response.data
    } catch (caught) {
      if (sequence !== querySequence.current || ownerRef.current !== owner) return null
      setPreview({ owner, loading: false, data: null, error: deletionError(caught, '삭제 가능 여부를 불러오지 못했습니다.') })
      if (caught instanceof ApiError && caught.status === 401) void logout()
      return null
    }
  }, [enabled, requestContext, productId, idsKey, includeProduct, owner, logout])

  useEffect(() => {
    setMutation(emptyMutation(owner))
    return () => { querySequence.current += 1 }
  }, [owner])
  useEffect(() => { void refresh(); return () => { querySequence.current += 1 } }, [refresh, revision])

  function findTarget(id: string | null, data = query.data): Target | null {
    return (id === null ? data?.product : data?.variants?.find(target => target.productVariantId === id)) ?? null
  }
  function open(id: string | null) {
    const latest = latestMutation.current
    if (!enabled || ownerRef.current !== owner || latest.busy || latest.accepted) return
    if (latest.command) {
      if (deletionTargetId(latest.command.target) === id) {
        interaction.current = { owner, locked: true }
        dialogSequence.current += 1
        const next = { ...latest, selection: latest.command.target }
        latestMutation.current = next
        setMutation(next)
      }
      return
    }
    const target = findTarget(id)
    if (query.loading || !deletionAllowed(target)) return
    interaction.current = { owner, locked: true }
    dialogSequence.current += 1
    const next = { ...emptyMutation(owner), selection: target }
    latestMutation.current = next
    setMutation(next)
  }
  function close() {
    const latest = latestMutation.current
    if (latest.busy || ownerRef.current !== owner) return
    interaction.current = { owner, locked: latest.command !== null }
    dialogSequence.current += 1
    const next = { ...latest, selection: null, error: latest.command ? latest.error : null }
    latestMutation.current = next
    setMutation(next)
  }
  async function reviewAgain() {
    if (!current.selection || current.command || current.busy) return
    const id = deletionTargetId(current.selection)
    const sequence = dialogSequence.current
    const data = await refresh()
    if (ownerRef.current !== owner || sequence !== dialogSequence.current || !data) return
    const target = findTarget(id, data)
    if (target) setMutation(value => ({ ...value, selection: target, error: null, needsReview: false }))
  }
  async function confirm(reason: string) {
    if (!enabled || !requestContext || !current.selection || current.needsReview || ownerRef.current !== owner
      || latestMutation.current.busy || latestMutation.current.selection !== current.selection || latestMutation.current.command !== current.command) return
    if (!current.command && (query.loading || !deletionAllowed(current.selection)
      || findTarget(deletionTargetId(current.selection))?.previewVersion !== current.selection.previewVersion)) {
      setMutation(value => ({ ...value, needsReview: true, error: '삭제 대상 정보가 변경되었습니다. 최신 정보를 다시 확인해 주세요.' }))
      return
    }
    const task = operation.begin()
    if (!task) return
    const command = current.command ?? { target: current.selection, body: { changeReason: reason.trim() }, key: crypto.randomUUID() }
    interaction.current = { owner, locked: true }
    const next = { ...current, command, busy: true, error: null }
    latestMutation.current = next
    setMutation(next)
    try {
      await deleteCatalogTarget(requestContext, command.target, command.body, command.key)
      if (!task.isCurrent()) return
      setMutation({ ...emptyMutation(owner), busy: true, accepted: command.target })
      try {
        await onDeleted(command.target)
        if (task.isCurrent()) setMutation(emptyMutation(owner))
      }
      catch { if (task.isCurrent()) setMutation(value => ({ ...value, error: '삭제는 완료되었습니다. 최신 목록을 다시 조회해 주세요.' })) }
    } catch (caught) {
      if (!task.isCurrent()) return
      const definitive = caught instanceof ApiError && caught.status >= 400 && caught.status < 500 && caught.status !== 408
      setMutation(value => ({ ...value, command: definitive ? null : command, needsReview: definitive,
        error: deletionError(caught, '삭제 결과를 확인하지 못했습니다. 같은 작업으로 다시 확인해 주세요.') }))
      if (definitive) setPreview({ owner, loading: false, data: null, error: '삭제 가능 여부를 다시 조회해 주세요.' })
      if (caught instanceof ApiError && caught.status === 401) void logout()
    } finally {
      task.finish()
      if (task.isCurrent()) setMutation(value => ({ ...value, busy: false }))
    }
  }
  async function retryAcceptedRead() {
    if (!current.accepted || current.busy) return
    const task = operation.begin()
    if (!task) return
    setMutation(value => ({ ...value, busy: true, error: null }))
    try {
      await onDeleted(current.accepted)
      if (task.isCurrent()) setMutation(emptyMutation(owner))
    } catch {
      if (task.isCurrent()) setMutation(value => ({ ...value, error: '삭제는 완료되었습니다. 최신 목록을 다시 조회해 주세요.' }))
    } finally { task.finish(); if (task.isCurrent()) setMutation(value => ({ ...value, busy: false })) }
  }

  return { ...current, query, locked, findTarget, open, close, confirm, refresh, reviewAgain, retryAcceptedRead,
    isLocked,
    canConfirm: Boolean(current.command) || (!current.needsReview && !query.loading && deletionAllowed(current.selection)
      && findTarget(current.selection ? deletionTargetId(current.selection) : null)?.previewVersion === current.selection?.previewVersion),
  }
}

function deletionError(caught: unknown, fallback: string) {
  return caught instanceof ApiError ? `${caught.message}${caught.correlationId ? ` (문의 코드: ${caught.correlationId})` : ''}` : fallback
}

export type CatalogDeletionController = ReturnType<typeof useCatalogDeletion>
