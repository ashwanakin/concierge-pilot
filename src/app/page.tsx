'use client'
import { useEffect, useState, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { 
  Users, Loader2, Calendar, Box, Wrench, Heart, Search, Filter, X, Truck, 
  Briefcase, CheckCircle2, Circle, UserCircle, Lock, LogOut
} from 'lucide-react'

// --- TYPES ---
type Visitor = {
  id: number; guest_name: string; unit_number: string; status: string;
  created_at: string; exit_time: string | null; phone: string;
  visitor_type: string; id_proof: string; company_name: string | null;
}

type Staff = {
  id: number; full_name: string; role: string; phone: string; is_present: boolean;
}

type StaffLog = {
  id: number; entry_time: string; exit_time: string | null;
  staff_members: { full_name: string; role: string; }
}

type TimeFilter = 'today' | '1w' | '1m' | 'all'

export default function ConciergeDashboard() {
  // --- AUTH STATE ---
  const [session, setSession] = useState<any>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')

  // --- APP STATE ---
  const [activeTab, setActiveTab] = useState<'active' | 'staff' | 'history'>('active')
  const [formData, setFormData] = useState({ name: '', unit: '', phone: '', visitorType: 'Guest', idProof: '', company: '' })
  const [activeVisitors, setActiveVisitors] = useState<Visitor[]>([])
  const [activeLoading, setActiveLoading] = useState(false)
  const [staffList, setStaffList] = useState<Staff[]>([])
  const [newStaff, setNewStaff] = useState({ name: '', role: 'Maid', phone: '' })
  const [showAddStaff, setShowAddStaff] = useState(false)
  const [logView, setLogView] = useState<'visitors' | 'staff'>('visitors')
  const [historyVisitors, setHistoryVisitors] = useState<Visitor[]>([])
  const [staffLogs, setStaffLogs] = useState<StaffLog[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('today')
  const [typeFilter, setTypeFilter] = useState<string>('All')
  const [searchQuery, setSearchQuery] = useState('') 

  // ------------------------------------------------------------------
  // 1. AUTHENTICATION CHECK
  // ------------------------------------------------------------------
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setAuthLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    return () => subscription.unsubscribe()
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setLoginError(error.message)
    else setLoginError('')
    setAuthLoading(false)
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    setSession(null)
  }

  // ------------------------------------------------------------------
  // 2. DATA ENGINES (Only run if session exists)
  // ------------------------------------------------------------------
  const fetchVisitorLogs = useCallback(async () => {
    if (!session) return
    setHistoryLoading(true)
    let query = supabase.from('visitors').select('*').neq('status', 'active').order('exit_time', { ascending: false })
    if (timeFilter !== 'all') {
      const date = new Date()
      date.setHours(0,0,0,0)
      if (timeFilter === '1w') date.setDate(date.getDate() - 7)
      else if (timeFilter === '1m') date.setMonth(date.getMonth() - 1)
      query = query.gte('created_at', date.toISOString())
    }
    if (typeFilter !== 'All') query = query.eq('visitor_type', typeFilter)
    if (searchQuery.trim() !== '') query = query.ilike('id_proof', `%${searchQuery}%`)
    const { data } = await query
    if (data) setHistoryVisitors(data)
    setHistoryLoading(false)
  }, [timeFilter, typeFilter, searchQuery, session])

  const fetchStaffLogs = useCallback(async () => {
    if (!session) return
    setHistoryLoading(true)
    let query = supabase.from('staff_logs').select(`id, entry_time, exit_time, staff_members ( full_name, role )`).order('entry_time', { ascending: false })
    if (timeFilter !== 'all') {
      const date = new Date()
      date.setHours(0,0,0,0)
      if (timeFilter === '1w') date.setDate(date.getDate() - 7)
      else if (timeFilter === '1m') date.setMonth(date.getMonth() - 1)
      query = query.gte('entry_time', date.toISOString())
    }
    const { data } = await query
    if (data) setStaffLogs(data as unknown as StaffLog[])
    setHistoryLoading(false)
  }, [timeFilter, session])

  const fetchStaff = useCallback(async () => {
    if (!session) return
    const { data } = await supabase.from('staff_members').select('*').order('full_name')
    if (data) setStaffList(data)
  }, [session])

  useEffect(() => {
    if (!session) return
    
    // Initial Load
    const fetchActive = async () => {
      const { data } = await supabase.from('visitors').select('*').eq('status', 'active').order('created_at', { ascending: false })
      if (data) setActiveVisitors(data)
    }
    fetchActive()
    fetchStaff()

    // Realtime Subs
    const visitorChannel = supabase.channel('realtime_visitors')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'visitors' }, (payload) => {
          if (payload.eventType === 'INSERT') setActiveVisitors((prev) => [payload.new as Visitor, ...prev])
          else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Visitor
            if (updated.status !== 'active') {
              setActiveVisitors((prev) => prev.filter(v => v.id !== updated.id))
              if (activeTab === 'history' && logView === 'visitors') fetchVisitorLogs() 
            }
          }
      }).subscribe()

    const staffChannel = supabase.channel('realtime_staff')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff_members' }, () => {
        fetchStaff()
      }).subscribe()

    return () => { 
      supabase.removeChannel(visitorChannel)
      supabase.removeChannel(staffChannel)
    }
  }, [activeTab, fetchVisitorLogs, fetchStaff, logView, session])

  useEffect(() => {
    if (activeTab === 'history' && session) {
      if (logView === 'visitors') fetchVisitorLogs()
      else fetchStaffLogs()
    }
  }, [activeTab, timeFilter, typeFilter, searchQuery, logView, fetchVisitorLogs, fetchStaffLogs, session])

  // --- HELPER ACTIONS ---
  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault(); setActiveLoading(true)
    const { error } = await supabase.from('visitors').insert([{ guest_name: formData.name, unit_number: formData.unit, phone: formData.phone, visitor_type: formData.visitorType, id_proof: formData.idProof, company_name: formData.visitorType === 'Delivery' ? formData.company : null, status: 'active' }])
    if (!error) setFormData({ name: '', unit: '', phone: '', visitorType: 'Guest', idProof: '', company: '' })
    setActiveLoading(false)
  }
  const handleCheckOut = async (id: number) => {
    setActiveVisitors((prev) => prev.filter(v => v.id !== id))
    await supabase.from('visitors').update({ status: 'exited', exit_time: new Date().toISOString() }).eq('id', id)
  }
  const handleStaffToggle = async (staff: Staff) => {
    setStaffList((prev) => prev.map(s => s.id === staff.id ? { ...s, is_present: !s.is_present } : s))
    if (!staff.is_present) {
      await supabase.from('staff_members').update({ is_present: true }).eq('id', staff.id)
      await supabase.from('staff_logs').insert([{ staff_id: staff.id, entry_time: new Date().toISOString() }])
    } else {
      await supabase.from('staff_members').update({ is_present: false }).eq('id', staff.id)
      const { data: openLog } = await supabase.from('staff_logs').select('id').eq('staff_id', staff.id).is('exit_time', null).limit(1).single()
      if (openLog) await supabase.from('staff_logs').update({ exit_time: new Date().toISOString() }).eq('id', openLog.id)
    }
  }
  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault()
    await supabase.from('staff_members').insert([{ full_name: newStaff.name, role: newStaff.role, phone: newStaff.phone }])
    setNewStaff({ name: '', role: 'Maid', phone: '' }); setShowAddStaff(false); fetchStaff()
  }

  // Helpers
  const formatTime = (isoString: string | null) => isoString ? new Date(isoString).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'
  const getTypeIcon = (type: string) => { switch(type) { case 'Delivery': return <Truck className="w-4 h-4 text-orange-600" />; case 'Service': return <Wrench className="w-4 h-4 text-gray-500" />; case 'Family': return <Heart className="w-4 h-4 text-red-500" />; default: return <Users className="w-4 h-4 text-blue-500" /> } }

  // ------------------------------------------------------------------
  // VIEW: LOADING
  // ------------------------------------------------------------------
  if (authLoading) return <div className="h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-blue-600"/></div>

  // ------------------------------------------------------------------
  // VIEW: LOGIN SCREEN (If no session)
  // ------------------------------------------------------------------
  if (!session) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col justify-center items-center p-4">
        <div className="bg-white p-8 rounded-xl shadow-lg w-full max-w-md border border-gray-100">
          <div className="flex flex-col items-center mb-6">
            <div className="bg-blue-100 p-3 rounded-full mb-3"><Lock className="w-8 h-8 text-blue-600" /></div>
            <h1 className="text-2xl font-bold text-gray-800">Concierge Pilot</h1>
            <p className="text-sm text-gray-500">Authorized Personnel Only</p>
          </div>
          
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase">Guard ID (Email)</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none mt-1" placeholder="guard@society.com" required />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase">Password</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none mt-1" placeholder="••••••••" required />
            </div>
            {loginError && <div className="text-red-500 text-sm bg-red-50 p-2 rounded text-center">{loginError}</div>}
            <button disabled={authLoading} className="w-full bg-blue-600 text-white py-3 rounded-lg font-bold hover:bg-blue-700 transition-colors">
              {authLoading ? 'Verifying...' : 'Login to Dashboard'}
            </button>
          </form>
        </div>
      </div>
    )
  }

  // ------------------------------------------------------------------
  // VIEW: MAIN DASHBOARD (If session exists)
  // ------------------------------------------------------------------
  return (
    <div className="max-w-6xl mx-auto p-6 space-y-8 font-sans text-gray-800">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-4">
        <div className="flex items-center space-x-3">
          <Users className="w-8 h-8 text-blue-600" />
          <h1 className="text-2xl font-bold">Concierge Pilot</h1>
        </div>
        <div className="flex flex-col md:flex-row gap-3 items-center">
          <div className="flex bg-gray-100 p-1 rounded-lg">
            <button onClick={() => setActiveTab('active')} className={`px-4 md:px-6 py-2 rounded-md text-sm font-medium transition-all ${activeTab === 'active' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-500'}`}>Visitors</button>
            <button onClick={() => setActiveTab('staff')} className={`px-4 md:px-6 py-2 rounded-md text-sm font-medium transition-all ${activeTab === 'staff' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-500'}`}>Staff</button>
            <button onClick={() => setActiveTab('history')} className={`px-4 md:px-6 py-2 rounded-md text-sm font-medium transition-all ${activeTab === 'history' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-500'}`}>Logs</button>
          </div>
          <button onClick={handleLogout} className="text-gray-400 hover:text-red-500 p-2 rounded-full hover:bg-red-50 transition-colors" title="Logout"><LogOut className="w-5 h-5"/></button>
        </div>
      </div>

      {activeTab === 'active' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <h2 className="text-lg font-semibold mb-4 text-gray-700">New Visitor Entry</h2>
            <form onSubmit={handleCheckIn} className="grid grid-cols-1 md:grid-cols-6 gap-4">
              <div className="md:col-span-1"><label className="text-xs font-semibold text-gray-500 uppercase">Unit #</label><input type="text" placeholder="101" value={formData.unit} onChange={(e) => setFormData({...formData, unit: e.target.value})} className="w-full p-2 border rounded mt-1" required /></div>
              <div className="md:col-span-2"><label className="text-xs font-semibold text-gray-500 uppercase">Name</label><input type="text" placeholder="John Doe" value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} className="w-full p-2 border rounded mt-1" required /></div>
              <div className="md:col-span-2"><label className="text-xs font-semibold text-gray-500 uppercase">Phone</label><input type="tel" placeholder="9876543210" value={formData.phone} onChange={(e) => setFormData({...formData, phone: e.target.value})} className="w-full p-2 border rounded mt-1" required /></div>
              <div className="md:col-span-1"><label className="text-xs font-semibold text-gray-500 uppercase">Type</label><select value={formData.visitorType} onChange={(e) => setFormData({...formData, visitorType: e.target.value})} className="w-full p-2 border rounded mt-1 bg-white"><option value="Guest">Guest</option><option value="Delivery">Delivery</option><option value="Service">Service</option><option value="Family">Family</option></select></div>
              {formData.visitorType === 'Delivery' && (<div className="md:col-span-6 animate-in fade-in slide-in-from-top-1"><label className="text-xs font-semibold text-orange-600 uppercase flex items-center gap-1"><Truck className="w-3 h-3" /> Delivery Company</label><input type="text" placeholder="e.g. Amazon" value={formData.company} onChange={(e) => setFormData({...formData, company: e.target.value})} className="w-full p-2 border border-orange-200 bg-orange-50 rounded mt-1" required /></div>)}
              <div className="md:col-span-6"><label className="text-xs font-semibold text-gray-500 uppercase">ID Proof (Optional)</label><input type="text" placeholder="Adhaar / DL" value={formData.idProof} onChange={(e) => setFormData({...formData, idProof: e.target.value})} className="w-full p-2 border rounded mt-1" /></div>
              <div className="md:col-span-1 flex items-end"><button disabled={activeLoading} className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700 font-medium transition-colors flex justify-center items-center gap-2">{activeLoading ? <Loader2 className="animate-spin w-4 h-4" /> : 'Check In'}</button></div>
            </form>
          </div>
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-4 bg-gray-50 border-b flex justify-between items-center"><h2 className="font-semibold text-gray-700">Visitor Status</h2><span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-xs font-bold uppercase">{activeVisitors.length} Active</span></div>
            <table className="w-full text-left">
              <thead className="bg-gray-50 text-gray-500 text-sm uppercase"><tr><th className="p-4">Time</th><th className="p-4">Type</th><th className="p-4">Details</th><th className="p-4">Contact</th><th className="p-4 text-right">Action</th></tr></thead>
              <tbody className="divide-y divide-gray-100">
                {activeVisitors.map((v) => (
                  <tr key={v.id} className="hover:bg-gray-50"><td className="p-4 text-gray-600 text-sm">{formatTime(v.created_at).split(',')[1]}</td><td className="p-4"><div className="flex flex-col"><div className="flex items-center gap-2 text-sm font-medium text-gray-700">{getTypeIcon(v.visitor_type)} {v.visitor_type}</div>{v.company_name && <span className="text-xs text-orange-600 ml-6">{v.company_name}</span>}</div></td><td className="p-4"><div className="font-medium">{v.guest_name}</div><div className="text-xs text-gray-500">Unit: {v.unit_number}</div></td><td className="p-4 text-sm text-gray-600"><div>{v.phone}</div><div className="text-xs font-mono text-blue-600 mt-1 bg-blue-50 inline-block px-1 rounded">{v.id_proof || 'No ID'}</div></td><td className="p-4 text-right"><button onClick={() => handleCheckOut(v.id)} className="text-red-600 hover:bg-red-50 px-3 py-1 rounded text-sm font-medium">Check Out</button></td></tr>
                ))}
                {activeVisitors.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-gray-400">No active visitors.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'staff' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center"><h2 className="text-lg font-semibold text-gray-800">Staff Attendance</h2><button onClick={() => setShowAddStaff(!showAddStaff)} className="text-sm bg-gray-800 text-white px-4 py-2 rounded hover:bg-black transition-colors">{showAddStaff ? 'Cancel' : '+ Add New Staff'}</button></div>
          {showAddStaff && (<div className="bg-gray-50 p-4 rounded-lg border border-gray-200 animate-in fade-in slide-in-from-top-2"><form onSubmit={handleAddStaff} className="flex flex-col md:flex-row gap-4 items-end"><div className="flex-1 w-full"><label className="text-xs uppercase font-bold text-gray-500">Full Name</label><input className="w-full p-2 border rounded" value={newStaff.name} onChange={e => setNewStaff({...newStaff, name: e.target.value})} placeholder="e.g. Ramesh Kumar" required /></div><div className="w-full md:w-48"><label className="text-xs uppercase font-bold text-gray-500">Role</label><select className="w-full p-2 border rounded bg-white" value={newStaff.role} onChange={e => setNewStaff({...newStaff, role: e.target.value})}><option>Maid</option><option>Driver</option><option>Cook</option><option>Guard</option><option>Cleaner</option></select></div><div className="w-full md:w-48"><label className="text-xs uppercase font-bold text-gray-500">Phone</label><input className="w-full p-2 border rounded" value={newStaff.phone} onChange={e => setNewStaff({...newStaff, phone: e.target.value})} placeholder="98..." /></div><button className="bg-green-600 text-white px-6 py-2 rounded hover:bg-green-700 font-medium w-full md:w-auto">Save</button></form></div>)}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">{staffList.map((staff) => (<div key={staff.id} className={`p-4 rounded-xl border flex justify-between items-center transition-all ${staff.is_present ? 'bg-green-50 border-green-200 shadow-sm' : 'bg-white border-gray-200 opacity-80'}`}><div className="flex items-center gap-3"><div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-white ${staff.is_present ? 'bg-green-500' : 'bg-gray-400'}`}>{staff.full_name.charAt(0)}</div><div><h3 className="font-bold text-gray-800">{staff.full_name}</h3><div className="text-xs text-gray-500 flex items-center gap-1"><Briefcase className="w-3 h-3" /> {staff.role}</div></div></div><button onClick={() => handleStaffToggle(staff)} className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${staff.is_present ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>{staff.is_present ? <><CheckCircle2 className="w-4 h-4" /> IN</> : <><Circle className="w-4 h-4" /> OUT</>}</button></div>))}</div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="space-y-6">
          <div className="flex justify-center"><div className="bg-gray-200 p-1 rounded-lg flex gap-1"><button onClick={() => setLogView('visitors')} className={`px-4 py-1.5 rounded-md text-sm font-semibold transition-all flex items-center gap-2 ${logView === 'visitors' ? 'bg-white shadow-sm text-blue-700' : 'text-gray-600 hover:text-gray-800'}`}><Users className="w-4 h-4" /> Visitor Logs</button><button onClick={() => setLogView('staff')} className={`px-4 py-1.5 rounded-md text-sm font-semibold transition-all flex items-center gap-2 ${logView === 'staff' ? 'bg-white shadow-sm text-green-700' : 'text-gray-600 hover:text-gray-800'}`}><UserCircle className="w-4 h-4" /> Staff Logs</button></div></div>
          {logView === 'visitors' && (<div className="animate-in fade-in zoom-in-95 duration-200 space-y-6"><div className="flex flex-col md:flex-row gap-4 bg-white p-4 rounded-xl border border-gray-100 shadow-sm"><div className="flex items-center gap-2 border-r pr-4"><Calendar className="w-4 h-4 text-gray-400" /><select value={timeFilter} onChange={(e) => setTimeFilter(e.target.value as TimeFilter)} className="bg-transparent text-sm font-medium text-gray-700 outline-none cursor-pointer"><option value="today">Today</option><option value="1w">Last 7 Days</option><option value="1m">Last 30 Days</option><option value="all">All Time</option></select></div><div className="flex items-center gap-2 border-r pr-4"><Filter className="w-4 h-4 text-gray-400" /><select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="bg-transparent text-sm font-medium text-gray-700 outline-none cursor-pointer"><option value="All">All Types</option><option value="Guest">Guest</option><option value="Delivery">Delivery</option><option value="Service">Service</option></select></div><div className="flex-1 relative"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input type="text" placeholder="Search ID..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full pl-9 pr-4 py-2 bg-gray-50 border rounded-lg text-sm outline-none" />{searchQuery && <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"><X className="w-3 h-3" /></button>}</div></div><div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden"><div className="p-4 bg-gray-50 border-b flex justify-between items-center"><h2 className="font-semibold text-gray-700">Visitor Entry Logs</h2>{historyLoading && <Loader2 className="animate-spin w-4 h-4 text-blue-600"/>}</div><table className="w-full text-left"><thead className="bg-gray-50 text-gray-500 text-sm uppercase"><tr><th className="p-4">Entry / Exit</th><th className="p-4">Visitor</th><th className="p-4">Type</th><th className="p-4">ID / Phone</th></tr></thead><tbody className="divide-y divide-gray-100">{historyVisitors.map((v) => (<tr key={v.id} className="hover:bg-gray-50"><td className="p-4 text-sm"><div className="text-gray-900 font-medium">{formatTime(v.created_at)}</div><div className="text-gray-500 text-xs mt-1">Out: {v.exit_time ? formatTime(v.exit_time) : 'Active'}</div></td><td className="p-4"><div className="font-medium text-gray-900">{v.guest_name}</div><div className="text-xs text-gray-500">Unit: {v.unit_number}</div></td><td className="p-4 text-sm text-gray-600"><div className="flex flex-col"><span className="flex items-center gap-2">{getTypeIcon(v.visitor_type)} {v.visitor_type}</span>{v.company_name && <span className="text-xs text-orange-600 pl-6">{v.company_name}</span>}</div></td><td className="p-4 text-sm text-gray-600"><div>{v.phone}</div><div className="text-xs font-mono text-blue-600 mt-1 bg-blue-50 inline-block px-1 rounded">{v.id_proof || 'No ID'}</div></td></tr>))}{historyVisitors.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-gray-400">No records found.</td></tr>}</tbody></table></div></div>)}
          {logView === 'staff' && (<div className="animate-in fade-in zoom-in-95 duration-200 space-y-6"><div className="flex flex-col md:flex-row gap-4 bg-white p-4 rounded-xl border border-gray-100 shadow-sm"><div className="flex items-center gap-2 pr-4"><Calendar className="w-4 h-4 text-gray-400" /><select value={timeFilter} onChange={(e) => setTimeFilter(e.target.value as TimeFilter)} className="bg-transparent text-sm font-medium text-gray-700 outline-none cursor-pointer"><option value="today">Today</option><option value="1w">Last 7 Days</option><option value="1m">Last 30 Days</option></select></div><div className="flex-1 text-xs text-gray-400 italic text-right flex items-center justify-end">Shows staff attendance history</div></div><div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden"><div className="p-4 bg-gray-50 border-b flex justify-between items-center"><h2 className="font-semibold text-gray-700">Staff Attendance Logs</h2>{historyLoading && <Loader2 className="animate-spin w-4 h-4 text-blue-600"/>}</div><table className="w-full text-left"><thead className="bg-gray-50 text-gray-500 text-sm uppercase"><tr><th className="p-4">Date</th><th className="p-4">Staff Member</th><th className="p-4">Role</th><th className="p-4">Shift Timing</th></tr></thead><tbody className="divide-y divide-gray-100">{staffLogs.map((log) => (<tr key={log.id} className="hover:bg-gray-50"><td className="p-4 text-sm text-gray-600 font-medium">{new Date(log.entry_time).toLocaleDateString()}</td><td className="p-4 font-bold text-gray-800">{log.staff_members?.full_name}</td><td className="p-4 text-sm"><span className="bg-gray-100 text-gray-600 px-2 py-1 rounded text-xs uppercase font-bold">{log.staff_members?.role}</span></td><td className="p-4 text-sm"><div className="flex items-center gap-2"><span className="text-green-700">In: {new Date(log.entry_time).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</span><span className="text-gray-300">|</span>{log.exit_time ? <span className="text-red-700">Out: {new Date(log.exit_time).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</span> : <span className="text-green-600 font-bold text-xs animate-pulse">ON DUTY</span>}</div></td></tr>))}{staffLogs.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-gray-400">No staff logs found.</td></tr>}</tbody></table></div></div>)}
        </div>
      )}
    </div>
  )
}