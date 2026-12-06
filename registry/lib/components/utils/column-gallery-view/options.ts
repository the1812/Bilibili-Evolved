import { defineOptionsMetadata } from '@/components/define'

export enum PageMode {
  Single = '单页',
  DoubleWithCover = '双页(有封面)',
  DoubleWithoutCover = '双页(无封面)',
}
export enum TurnDirection {
  Right = '向右翻页',
  Left = '向左翻页',
}
export const options = defineOptionsMetadata({
  pageMode: {
    displayName: '页面布局',
    defaultValue: PageMode.Single,
    dropdownEnum: PageMode,
  },
  turnDirection: {
    displayName: '翻页方向',
    defaultValue: TurnDirection.Right,
    dropdownEnum: TurnDirection,
  },
})
