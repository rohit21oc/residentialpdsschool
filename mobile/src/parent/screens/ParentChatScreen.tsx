import React from 'react';
import { View, StyleSheet } from 'react-native';
import { TH } from '../../theme/teacherHome';
import { ChatThread } from '../../components/ChatThread';
import { useParentChildren, NoActiveChild } from '../ParentChildContext';
import { ParentHeader } from '../ui';

/**
 * Parent ↔ school chat for the active child. Office staff, the accountant, the
 * principal and the child's teachers can all answer in this one conversation.
 */
export const ParentChatScreen: React.FC<{ onBack: () => void; onOpenChildren: () => void; onOpenFees: () => void }> = ({ onBack, onOpenChildren, onOpenFees }) => {
  const { activeChild } = useParentChildren();
  return (
    <View style={styles.screen}>
      <ParentHeader title="Message school" child={activeChild} onBack={onBack} onPressChild={onOpenChildren} />
      {activeChild ? <ChatThread key={activeChild.id} studentId={activeChild.id} side="PARENT" onOpenFees={onOpenFees} /> : <View style={{ padding: 16 }}><NoActiveChild /></View>}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: TH.bg },
});
