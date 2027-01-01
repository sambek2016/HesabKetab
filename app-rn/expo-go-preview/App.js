import React, { useMemo, useRef, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, Pressable, ScrollView, Modal, PanResponder, StyleSheet, StatusBar } from 'react-native';

const initialChats = [{ id: 'welcome', title: 'گفتگوی آزمایشی', messages: [{ id: 'm1', role: 'assistant', text: 'سلام! این پیش‌نمایش دستیار هوشمند حساب‌کتاب است. در این نسخه فقط ظاهر و جریان گفتگو آزمایش می‌شود و مدل هوش مصنوعی واقعی اجرا نمی‌شود.' }] }];

export default function App() {
  const [chats, setChats] = useState(initialChats);
  const [activeId, setActiveId] = useState('welcome');
  const [panel, setPanel] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [draft, setDraft] = useState('');
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const dragStart = useRef({ x: 0, y: 0 });
  const activeChat = chats.find(c => c.id === activeId) || chats[0];
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 7,
    onPanResponderGrant: () => { dragStart.current = position; },
    onPanResponderMove: (_, g) => setPosition({ x: dragStart.current.x + g.dx, y: dragStart.current.y + g.dy }),
    onPanResponderRelease: () => setPosition(p => ({ x: Math.max(8, Math.min(bounds.width - 68, p.x)), y: Math.max(8, Math.min(bounds.height - 68, p.y)) }))
  }), [position, bounds]);

  function newChat() {
    const id = String(Date.now());
    setChats(old => [{ id, title: 'گفتگوی جدید', messages: [] }, ...old]);
    setActiveId(id); setShowHistory(false);
  }
  function send() {
    const text = draft.trim();
    if (!text) return;
    const userMessage = { id: String(Date.now()), role: 'user', text };
    const answer = { id: String(Date.now() + 1), role: 'assistant', text: 'این پاسخ نمونه است. در نسخهٔ اصلی، مدل آفلاین Qwen پاسخ می‌دهد. فعلاً اتصال به مدل و اطلاعات مالی فعال نیست.' };
    setChats(old => old.map(c => c.id === activeId ? { ...c, title: c.messages.length ? c.title : text.slice(0, 24), messages: [...c.messages, userMessage, answer] } : c));
    setDraft('');
  }

  return <SafeAreaView style={s.safe} onLayout={e => {
    const { width, height } = e.nativeEvent.layout; setBounds({ width, height });
    if (position.x === 0 && position.y === 0) setPosition({ x: Math.max(8, width - 70), y: Math.max(8, height - 150) });
  }}>
    <StatusBar barStyle="light-content" />
    <View style={s.header}><Text style={s.headerTitle}>حساب‌کتاب</Text><Text style={s.headerSub}>پیش‌نمایش دستیار هوشمند در Expo Go</Text></View>
    <View style={s.center}><Text style={s.heading}>آزمایش رابط کاربری</Text><Text style={s.info}>آیکن شناور را بکشید و لمس کنید. چت، گفتگوی جدید و تاریخچه در این نسخه نمایشی هستند.</Text><Text style={s.note}>مدل آفلاین و میکروفون در Expo Go اجرا نمی‌شوند.</Text></View>
    <View {...pan.panHandlers} style={[s.fab, { left: position.x, top: position.y }]}><Pressable onPress={() => { setPanel(true); setShowHistory(false); }} style={s.fabTouch}><Text style={s.fabIcon}>✦</Text></Pressable></View>
    <Modal visible={panel} animationType="fade" transparent onRequestClose={() => setPanel(false)}>
      <View style={s.overlay}><View style={s.modal}>
        <View style={s.topbar}><Pressable onPress={() => setPanel(false)}><Text style={s.action}>بستن</Text></Pressable><Text style={s.title}>دستیار هوشمند</Text><Pressable onPress={() => setShowHistory(v => !v)}><Text style={s.action}>گفتگوها</Text></Pressable></View>
        {showHistory ? <View style={{ flex: 1 }}><Pressable style={s.newButton} onPress={newChat}><Text style={s.newText}>＋ گفتگوی جدید</Text></Pressable><ScrollView>{chats.map(c => <Pressable key={c.id} style={s.historyItem} onPress={() => { setActiveId(c.id); setShowHistory(false); }}><Text style={s.historyTitle}>{c.title}</Text><Text style={s.historySub}>{c.messages.length} پیام</Text></Pressable>)}</ScrollView></View> : <>
          <ScrollView style={s.messages} contentContainerStyle={{ padding: 12 }}>{activeChat.messages.map(m => <View key={m.id} style={[s.bubble, m.role === 'user' ? s.userBubble : s.botBubble]}><Text style={s.bubbleText}>{m.text}</Text></View>)}{!activeChat.messages.length && <Text style={s.empty}>پیام خود را بنویسید…</Text>}</ScrollView>
          <View style={s.composer}><Pressable style={s.send} onPress={send}><Text style={s.sendText}>ارسال</Text></Pressable><TextInput value={draft} onChangeText={setDraft} placeholder="پیام خود را بنویسید…" placeholderTextColor="#8392A5" style={s.input} multiline /></View>
          <Text style={s.disclaimer}>نسخهٔ نمایشی؛ پاسخ‌ها نمونه هستند.</Text>
        </>}
      </View></View>
    </Modal>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  safe:{flex:1,backgroundColor:'#071426'}, header:{padding:22,borderBottomWidth:1,borderColor:'#203854'}, headerTitle:{color:'#fff',fontSize:23,fontWeight:'800',textAlign:'right'}, headerSub:{color:'#A9BDD5',textAlign:'right',marginTop:5},
  center:{flex:1,alignItems:'center',justifyContent:'center',padding:30}, heading:{color:'#fff',fontSize:24,fontWeight:'800',marginBottom:12}, info:{color:'#D4DFEB',textAlign:'center',lineHeight:27}, note:{color:'#FFCE75',textAlign:'center',marginTop:18},
  fab:{position:'absolute',width:58,height:58,borderRadius:29,backgroundColor:'#1976D2',elevation:8,zIndex:5}, fabTouch:{flex:1,alignItems:'center',justifyContent:'center'}, fabIcon:{color:'white',fontSize:30},
  overlay:{flex:1,backgroundColor:'rgba(0,0,0,0.55)',justifyContent:'center',alignItems:'center',padding:12}, modal:{width:'100%',maxWidth:620,height:'88%',backgroundColor:'#F5F7FA',borderRadius:22,overflow:'hidden'},
  topbar:{backgroundColor:'#102541',padding:15,flexDirection:'row',justifyContent:'space-between',alignItems:'center'}, title:{color:'white',fontWeight:'800',fontSize:18}, action:{color:'#8ED7FF',fontWeight:'700'},
  messages:{flex:1}, bubble:{maxWidth:'88%',padding:12,borderRadius:16,marginBottom:10}, userBubble:{alignSelf:'flex-start',backgroundColor:'#D8EAFB'}, botBubble:{alignSelf:'flex-end',backgroundColor:'#fff',borderWidth:1,borderColor:'#E1E7EF'}, bubbleText:{color:'#172435',textAlign:'right',lineHeight:24,fontSize:15}, empty:{textAlign:'center',color:'#6B7C90',marginTop:40},
  composer:{flexDirection:'row',padding:10,gap:8,borderTopWidth:1,borderColor:'#E0E6EE',alignItems:'center'}, input:{flex:1,backgroundColor:'white',borderRadius:16,paddingHorizontal:12,paddingVertical:9,maxHeight:90,textAlign:'right',color:'#172435'}, send:{backgroundColor:'#1769AA',paddingHorizontal:15,paddingVertical:12,borderRadius:14}, sendText:{color:'white',fontWeight:'800'}, disclaimer:{color:'#7C8998',textAlign:'center',fontSize:11,paddingBottom:8},
  newButton:{margin:12,padding:13,borderRadius:12,backgroundColor:'#1769AA'}, newText:{color:'white',textAlign:'center',fontWeight:'800'}, historyItem:{backgroundColor:'white',marginHorizontal:12,marginBottom:8,borderRadius:12,padding:14}, historyTitle:{color:'#172435',textAlign:'right',fontWeight:'700'}, historySub:{color:'#75869A',textAlign:'right',marginTop:4,fontSize:12}
});
