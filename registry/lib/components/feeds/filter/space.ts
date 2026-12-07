import { watch } from 'vue'
import { FeedsCard, forEachFeedsCard } from '@/components/feeds/api'
import { hasBlockedCardPatterns } from './pattern'
import { useFeedsFilterState } from './state'

export const setupSpaceFilter = async () => {
  const { validPatterns, types, specialTypes, isTypeDisabled } = useFeedsFilterState()
  const updateCard = (card: FeedsCard) => {
    const blocked =
      isTypeDisabled(card.type.id) ||
      (card.element.hasAttribute('data-self-repost') && isTypeDisabled(-1)) ||
      hasBlockedCardPatterns(card, validPatterns.value)
    card.element.classList.toggle('space-feeds-filter-block', blocked)
  }
  const manager = await forEachFeedsCard({ added: updateCard })
  if (!manager) {
    return
  }
  watch([validPatterns, types, specialTypes], () => {
    manager.cards.forEach(updateCard)
  })
  manager.cards.forEach(updateCard)
}
