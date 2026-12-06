// LearnMind AI — authenticated cloud quiz-progress sync with browser fallback.
// Uses the same Firebase app name as student-portal.html so Firebase Auth state is shared.
import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { getFirestore, doc, setDoc, collection, getDocs } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

function config(){ try{return JSON.parse(localStorage.getItem('lm_fb')||'null');}catch{return null;} }
function services(){
  const cfg=config();
  if(!cfg?.apiKey || !cfg?.projectId) return null;
  try {
    const app=getApps().find(a=>a.name==='student-portal') || initializeApp(cfg,'student-portal');
    return {auth:getAuth(app),db:getFirestore(app)};
  } catch(error){ console.warn('Quiz cloud sync initialization failed',error); return null; }
}
function localKey(){const uid=localStorage.getItem('lm_current_student')||'guest';return 'lm_quiz_progress_'+uid;}
function saveLocal(record){try{const saved=JSON.parse(localStorage.getItem(localKey())||'{}');saved[record.title]=record;localStorage.setItem(localKey(),JSON.stringify(saved));return true;}catch{return false;}}

window.learnMindSaveQuizProgress=async function(record){
  const localSaved=saveLocal(record);
  const svc=services();
  const user=svc?.auth?.currentUser;
  if(!svc || !user){return {cloud:false,local:localSaved,reason:'Sign in through the Student Portal to sync across devices.'};}
  try{
    await setDoc(doc(svc.db,'students',user.uid,'quizProgress',record.lessonId),{
      lessonId:record.lessonId,title:record.title,course:record.course,grade:record.grade,
      score:record.score,total:record.total,percent:record.percent,completedAt:record.completedAt,
      updatedAt:new Date().toISOString()
    },{merge:true});
    return {cloud:true,local:localSaved};
  }catch(error){console.warn('Quiz progress cloud write failed',error);return {cloud:false,local:localSaved,reason:'Cloud sync blocked; saved locally.'};}
};

window.learnMindLoadQuizProgress=async function(){
  const svc=services(), user=svc?.auth?.currentUser;
  if(!svc || !user) return [];
  try{const snap=await getDocs(collection(svc.db,'students',user.uid,'quizProgress'));return snap.docs.map(d=>({lessonId:d.id,...d.data()}));}
  catch(error){console.warn('Quiz progress cloud read failed',error);return [];}
};
