import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { uid, type Task } from "./model";

export default function TaskChecklist({ initial = [] }: { initial?: Task["items"] }) {
  const [items, setItems] = useState(initial);
  return <section className="task-subtasks">
    <div className="section-heading"><div><h3>Checklist của tôi</h3><p>{items.filter(i => i.done).length}/{items.length} mục đã hoàn thành</p></div>
      <button type="button" className="btn" onClick={() => setItems([...items, { id: uid(), text: "", done: false }])}><Plus size={15}/>Thêm bước</button></div>
    <input type="hidden" name="taskItems" value={JSON.stringify(items.filter(i => i.text.trim()).map(i => ({...i, text: i.text.trim()})))}/>
    {items.map((item, index) => <div className="subtask-row" key={item.id}>
      <input type="checkbox" aria-label={`Hoàn thành bước ${index + 1}`} checked={item.done} onChange={e => setItems(items.map(i => i.id === item.id ? {...i, done: e.target.checked} : i))}/>
      <input aria-label={`Nội dung bước ${index + 1}`} maxLength={300} value={item.text} placeholder="Việc nhỏ cần thực hiện…" onChange={e => setItems(items.map(i => i.id === item.id ? {...i, text: e.target.value} : i))}/>
      <button type="button" className="icon-btn" aria-label={`Xóa bước ${index + 1}`} onClick={() => setItems(items.filter(i => i.id !== item.id))}><Trash2 size={16}/></button>
    </div>)}
    {!items.length && <p>Chia công việc thành các bước nhỏ và tick khi thực hiện xong.</p>}
  </section>;
}
