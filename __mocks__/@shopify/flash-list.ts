import React from 'react';
import { FlatList, type FlatListProps } from 'react-native';

export const FlashList = React.forwardRef<unknown, FlatListProps<unknown>>((props, ref) => {
  const innerRef = React.useRef<FlatList<unknown> | null>(null);

  React.useImperativeHandle(ref, () => ({
    scrollToIndex: async (params: {
      index: number;
      animated?: boolean;
      viewPosition?: number;
      viewOffset?: number;
    }) => {
      innerRef.current?.scrollToIndex(params);
    },
    scrollToOffset: (params: { offset: number; animated?: boolean }) => {
      innerRef.current?.scrollToOffset(params);
    },
    scrollToTop: (params?: { animated?: boolean }) => {
      innerRef.current?.scrollToOffset({ offset: 0, animated: params?.animated });
    },
    scrollToEnd: (params?: { animated?: boolean }) => {
      innerRef.current?.scrollToEnd(params);
    },
  }));

  return React.createElement(FlatList, { ...props, ref: innerRef });
});

FlashList.displayName = 'FlashList';
