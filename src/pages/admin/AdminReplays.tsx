import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Edit, Save, Loader2, Image as ImageIcon, Video, FileText, Quote, Users, Clock, Award, FolderSearch, Check, Upload, FolderPlus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { ImageUpload } from "@/components/admin/ImageUpload";

interface Highlight { time: string; title: string; description: string; image_url: string; }
interface VideoItem { youtube_id: string; title: string; description: string; }
interface Testimonial { name: string; role: string; quote: string; image_url: string; }

interface ReplayData {
  hero_video_url: string;
  stats: { participants: string; photos: string; videos: string; duration: string; };
  highlights: Highlight[];
  photos: string[];
  videos: VideoItem[];
  testimonials: Testimonial[];
  souvenirs: { quote: string; key_figures: string; };
}

const defaultReplayData: ReplayData = {
  hero_video_url: "",
  stats: { participants: "", photos: "", videos: "", duration: "" },
  highlights: [],
  photos: [],
  videos: [],
  testimonials: [],
  souvenirs: { quote: "", key_figures: "" }
};

export default function AdminReplays() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [formData, setFormData] = useState<ReplayData>(defaultReplayData);
  const [scanPath, setScanPath] = useState<string>("");
  const [isBatchUploading, setIsBatchUploading] = useState(false);
  const batchFileInputRef = useRef<HTMLInputElement>(null);

  const { data: eventsData, isLoading } = useQuery({
    queryKey: ["admin-events"],
    queryFn: async () => {
      const res = await fetch("/api-public.php?action=events");
      const json = await res.json();
      return json.data || { upcoming: [], past: [] };
    },
  });

  // Ne montrer que les événements/séjours passés
  const pastEvents = eventsData?.past || [];
  const selectedEvent = pastEvents.find((e: any) => e.id.toString() === selectedEventId);

  // Médias actuellement activés dans le diaporama Hero
  const { data: heroSlides = [] } = useQuery<any[]>({
    queryKey: ["admin-hero-slides"],
    queryFn: async () => {
      const token = localStorage.getItem("mdiv_admin_token") || localStorage.getItem("mdiv_token");
      const res = await fetch("/api/hero_media.php?action=list_admin", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: "include",
      });
      const json = await res.json();
      return json.data || [];
    },
  });

  const activeHeroUrls = new Set(
    heroSlides.filter((s: any) => s.is_active).map((s: any) => String(s.media_url).trim())
  );

  const toggleHeroMedia = useMutation({
    mutationFn: async ({ url, active }: { url: string; active: boolean }) => {
      const normalizedUrl = url.startsWith("http") || url.startsWith("/") ? url : `/${url}`;
      const token = localStorage.getItem("mdiv_admin_token") || localStorage.getItem("mdiv_token");
      const res = await fetch("/api/hero_media.php?action=toggle_gallery_media", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: "include",
        body: JSON.stringify({
          media_url: normalizedUrl,
          media_type: "image",
          event_id: selectedEvent ? Number(selectedEvent.id) : null,
          source_type: "replay_gallery",
          source_label: selectedEvent ? `Galerie · ${selectedEvent.title}` : "Galerie Replay",
          is_active: active,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Erreur mise à jour Hero");
      return json;
    },
    onSuccess: (_d, vars) => {
      toast({
        title: vars.active ? "Ajouté au Hero de la page d'accueil" : "Retiré du Hero",
        description: vars.active
          ? "Ce média apparaîtra dans le diaporama dynamique de la page d'accueil."
          : "Le média n'apparaît plus dans le Hero (le fichier reste conservé).",
      });
      queryClient.invalidateQueries({ queryKey: ["admin-hero-slides"] });
      queryClient.invalidateQueries({ queryKey: ["hero-media-public"] });
    },
    onError: (err: any) => toast({ variant: "destructive", title: "Erreur", description: err.message }),
  });

  useEffect(() => {
    if (selectedEvent) {
      if (selectedEvent.replay_data) {
        try {
          const parsed = JSON.parse(selectedEvent.replay_data);
          // Fusionner avec les valeurs par défaut pour éviter les undefined
          setFormData({
            ...defaultReplayData,
            ...parsed,
            stats: { ...defaultReplayData.stats, ...(parsed.stats || {}) },
            souvenirs: { ...defaultReplayData.souvenirs, ...(parsed.souvenirs || {}) }
          });
        } catch (e) {
          console.error("Erreur parsing replay_data", e);
          setFormData(defaultReplayData);
        }
      } else {
        setFormData(defaultReplayData);
      }
    }
  }, [selectedEventId, selectedEvent]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!selectedEventId) throw new Error("Aucun événement sélectionné");
      const res = await fetch("/api-admin.php?action=save_replay_data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedEventId, replay_data: formData })
      });
      const d = await res.json();
      if (!d.success) throw new Error(d.error);
      return d;
    },
    onSuccess: () => {
      toast({ title: "Données de Replay sauvegardées avec succès !" });
      queryClient.invalidateQueries({ queryKey: ["admin-events"] });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "Erreur", description: err.message });
    }
  });

  const extractYouTubeId = (url: string) => {
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:.*v=|.*\/))([^"&?\/\s]{11})/);
    return match ? match[1] : url; // Retourne l'URL si ce n'est pas un lien standard
  };

  const handleBatchUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsBatchUploading(true);
    const uploadedUrls: string[] = [];
    let errorCount = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const data = new FormData();
      data.append("file", file);

      try {
        const res = await fetch("/api-admin.php?action=upload_image", {
          method: "POST",
          body: data
        });
        const json = await res.json();
        if (json.success && json.url) {
          uploadedUrls.push(json.url);
        } else {
          errorCount++;
        }
      } catch (err) {
        errorCount++;
      }
    }

    setIsBatchUploading(false);
    if (batchFileInputRef.current) batchFileInputRef.current.value = "";

    if (uploadedUrls.length > 0) {
      toast({
        title: "Photos téléversées !",
        description: `${uploadedUrls.length} photo(s) ajoutée(s) avec succès.${errorCount > 0 ? ` (${errorCount} erreur(s))` : ''}`
      });
      const currentPhotos = formData.photos.filter(p => p.trim() !== "");
      setFormData(prev => ({ ...prev, photos: [...currentPhotos, ...uploadedUrls] }));
    } else {
      toast({
        variant: "destructive",
        title: "Erreur d'envoi",
        description: "Aucune photo n'a pu être téléversée."
      });
    }
  };

  const scanMutation = useMutation({
    mutationFn: async () => {
      if (!scanPath) throw new Error("Veuillez indiquer un chemin de dossier");
      const res = await fetch("/api-admin.php?action=scan_directory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: scanPath })
      });
      const d = await res.json();
      if (!d.success) throw new Error(d.error);
      return d.images;
    },
    onSuccess: (images: string[]) => {
      if (images.length === 0) {
        toast({ title: "Dossier scanné", description: "Aucune image trouvée dans ce dossier." });
        return;
      }
      toast({ title: "Images récupérées", description: `${images.length} images ajoutées avec succès.` });
      // Ajouter les nouvelles images sans écraser celles existantes (et enlever les entrées vides)
      const currentPhotos = formData.photos.filter(p => p.trim() !== "");
      setFormData({ ...formData, photos: [...currentPhotos, ...images] });
      setScanPath("");
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "Erreur de scan", description: err.message });
    }
  });

  if (isLoading) return <div className="py-10 flex justify-center"><Loader2 className="animate-spin text-gold" /></div>;

  return (
    <div className="space-y-8 pb-10">
      <div>
        <h1 className="font-display text-3xl mb-2">Gestion des Replays</h1>
        <p className="text-muted-foreground">Enrichissez les pages "Revivre l'événement" avec des médias et statistiques.</p>
      </div>

      <div className="glass-strong p-6 rounded-sm border border-border">
        <label className="block text-xs uppercase tracking-[0.1em] text-slate-700 dark:text-slate-200 font-semibold mb-2">Sélectionner un événement passé</label>
        <select 
          className="w-full bg-[#0a0d0f] border border-border rounded-sm px-4 py-3 text-sm focus:border-gold outline-none text-white font-medium cursor-pointer"
          value={selectedEventId}
          onChange={(e) => setSelectedEventId(e.target.value)}
        >
          <option value="" className="bg-[#0a0d0f] text-white py-2">-- Choisir un événement --</option>
          {pastEvents.map((ev: any) => (
            <option key={ev.id} value={ev.id.toString()} className="bg-[#0a0d0f] text-white py-2">[{ev.type}] {ev.title} - {new Date(ev.date).toLocaleDateString()}</option>
          ))}
        </select>
      </div>

      {selectedEventId && (
        <div className="space-y-8 animate-fade-in">
          
          {/* HEADER & HERO */}
          <div className="glass-strong p-6 rounded-sm border border-border space-y-4">
            <h2 className="text-xl font-display text-gold flex items-center gap-2"><Video size={20} /> Hero Section</h2>
            <div>
              <label className="block text-xs uppercase tracking-[0.1em] text-slate-700 dark:text-slate-200 font-semibold mb-2">URL de la vidéo de fond (MP4 ou lien direct)</label>
              <input 
                type="text" className="w-full bg-[#0a0d0f] border border-border rounded-sm px-4 py-3 text-sm"
                placeholder="https://.../video.mp4"
                value={formData.hero_video_url}
                onChange={e => setFormData({...formData, hero_video_url: e.target.value})}
              />
            </div>
          </div>

          {/* STATISTIQUES */}
          <div className="glass-strong p-6 rounded-sm border border-border space-y-4">
            <h2 className="text-xl font-display text-gold flex items-center gap-2"><Users size={20} /> Statistiques clés</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-2">Participants (ex: 150+)</label>
                <input type="text" className="w-full bg-[#0a0d0f] border border-border rounded-sm px-4 py-3 text-sm"
                  value={formData.stats.participants} onChange={e => setFormData({...formData, stats: {...formData.stats, participants: e.target.value}})} />
              </div>
              <div>
                <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-2">Photos (ex: 500+)</label>
                <input type="text" className="w-full bg-[#0a0d0f] border border-border rounded-sm px-4 py-3 text-sm"
                  value={formData.stats.photos} onChange={e => setFormData({...formData, stats: {...formData.stats, photos: e.target.value}})} />
              </div>
              <div>
                <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-2">Vidéos (ex: 12)</label>
                <input type="text" className="w-full bg-[#0a0d0f] border border-border rounded-sm px-4 py-3 text-sm"
                  value={formData.stats.videos} onChange={e => setFormData({...formData, stats: {...formData.stats, videos: e.target.value}})} />
              </div>
              <div>
                <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-2">Durée (ex: 48h)</label>
                <input type="text" className="w-full bg-[#0a0d0f] border border-border rounded-sm px-4 py-3 text-sm"
                  value={formData.stats.duration} onChange={e => setFormData({...formData, stats: {...formData.stats, duration: e.target.value}})} />
              </div>
            </div>
          </div>

          {/* PHOTOS (Masonry) */}
          <div className="glass-strong p-6 rounded-sm border border-border space-y-4">
            <h2 className="text-xl font-display text-gold flex items-center gap-2"><ImageIcon size={20} /> Galerie Photos ({formData.photos.filter(p => p.trim() !== "").length})</h2>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
              <div className="bg-gradient-to-r from-blue-950/40 to-indigo-950/40 p-4 rounded-sm border border-blue-500/30">
                <h3 className="text-sm font-bold text-blue-400 mb-1 flex items-center gap-2">
                  <Upload size={16} /> Importer des photos depuis votre ordinateur
                </h3>
                <p className="text-xs text-muted-foreground mb-3">Sélectionnez plusieurs photos à la fois depuis votre PC pour les téléverser automatiquement.</p>
                <input 
                  type="file" 
                  multiple 
                  accept="image/*" 
                  ref={batchFileInputRef}
                  className="hidden" 
                  onChange={handleBatchUpload}
                />
                <button 
                  className="btn-gold w-full py-2.5 text-xs rounded-sm flex items-center justify-center gap-2 font-bold cursor-pointer"
                  onClick={() => batchFileInputRef.current?.click()}
                  disabled={isBatchUploading}
                >
                  {isBatchUploading ? <Loader2 className="animate-spin" size={16} /> : <FolderPlus size={16} />}
                  {isBatchUploading ? "Téléversement des photos en cours..." : "Sélectionner des fichiers sur mon PC"}
                </button>
              </div>

              <div className="bg-black/20 p-4 rounded-sm border border-border/50">
                <h3 className="text-sm font-bold mb-1 flex items-center gap-2">
                  <FolderSearch size={16} /> Récupérer depuis un dossier serveur
                </h3>
                <p className="text-xs text-muted-foreground mb-3">Chemin du dossier dans le projet (ex: <code>assets/events/namaste</code>)</p>
                <div className="flex gap-2">
                  <input type="text" className="flex-1 bg-[#0a0d0f] border border-border rounded-sm px-3 py-2 text-xs"
                    placeholder="Ex: assets/events/namaste" value={scanPath}
                    onChange={e => setScanPath(e.target.value)} />
                  <button 
                    className="btn-ghost-gold px-3 py-2 text-xs rounded-sm flex items-center gap-1.5 font-bold shrink-0 cursor-pointer"
                    onClick={() => scanMutation.mutate()}
                    disabled={scanMutation.isPending}
                  >
                    {scanMutation.isPending ? <Loader2 className="animate-spin" size={14} /> : <Plus size={14} />}
                    Scanner
                  </button>
                </div>
                <button 
                  type="button" 
                  onClick={() => { setScanPath("assets/events/namaste"); scanMutation.mutate(); }}
                  className="text-[11px] text-gold hover:underline mt-2 inline-flex items-center gap-1 cursor-pointer"
                >
                  ✨ Charger les 34 photos du dossier Namaste
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {formData.photos.map((photo, index) => {
                const normalizedUrl = photo ? (photo.startsWith('http') || photo.startsWith('/') ? photo : `/${photo}`) : '';
                const inHero = Boolean(normalizedUrl && activeHeroUrls.has(normalizedUrl));
                return (
                  <div key={index} className="flex flex-col gap-2 bg-black/20 p-3 rounded-sm border border-border/50">
                    <div className="flex gap-3 items-center">
                      <div className="w-12 h-12 bg-black/40 rounded-sm overflow-hidden flex-shrink-0 border border-border/50 flex items-center justify-center">
                        {photo ? <img src={normalizedUrl} alt="" className="w-full h-full object-cover" /> : <ImageIcon className="w-5 h-5 text-muted-foreground opacity-50" />}
                      </div>
                      <input type="text" className="flex-1 bg-[#0a0d0f] border border-border rounded-sm px-3 py-2 text-sm outline-none focus:border-gold transition-colors"
                        placeholder="URL de l'image (ex: assets/...)" value={photo}
                        onChange={e => { const np = [...formData.photos]; np[index] = e.target.value; setFormData({...formData, photos: np}); }} />
                      <button className="bg-red-500/10 text-red-500 p-2 rounded-sm hover:bg-red-500/20 transition-colors" title="Supprimer"
                        onClick={() => { const np = formData.photos.filter((_, i) => i !== index); setFormData({...formData, photos: np}); }}><Trash2 size={16} /></button>
                    </div>
                    {normalizedUrl && (
                      <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-1 border-t border-border/40">
                        <input
                          type="checkbox"
                          checked={inHero}
                          onChange={(e) => toggleHeroMedia.mutate({ url: normalizedUrl, active: e.target.checked })}
                          className="w-3.5 h-3.5 accent-amber-500 cursor-pointer"
                        />
                        <span className={inHero ? "text-gold font-semibold" : ""}>
                          Afficher dans le Hero de la page d&apos;accueil
                        </span>
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
            <button className="btn-ghost-gold w-full py-3 text-xs flex justify-center items-center gap-2 mt-4"
              onClick={() => setFormData({...formData, photos: [...formData.photos, ""]})}><Plus size={14} /> Ajouter une photo manuellement</button>
          </div>

          {/* VIDEOS (YouTube) */}
          <div className="glass-strong p-6 rounded-sm border border-border space-y-4">
            <h2 className="text-xl font-display text-gold flex items-center gap-2"><Video size={20} /> Galerie Vidéos YouTube</h2>
            <div className="space-y-6">
              {formData.videos.map((vid, index) => (
                <div key={index} className="bg-black/20 p-5 rounded-sm border border-border/50 relative">
                  <div className="absolute top-4 right-4">
                    <button className="bg-red-500/10 text-red-500 p-2 rounded-sm hover:bg-red-500/20 transition-colors"
                      onClick={() => { const nv = formData.videos.filter((_, i) => i !== index); setFormData({...formData, videos: nv}); }}><Trash2 size={16} /></button>
                  </div>
                  <h3 className="text-xs font-bold text-gold mb-4 uppercase tracking-widest">Vidéo #{index + 1}</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-1">Lien YouTube (ou ID)</label>
                      <input type="text" className="w-full bg-[#0a0d0f] border border-border rounded-sm px-3 py-2 text-sm outline-none focus:border-gold transition-colors"
                        placeholder="https://youtube.com/watch?v=..." value={vid.youtube_id}
                        onChange={e => {
                          const nv = [...formData.videos];
                          nv[index].youtube_id = extractYouTubeId(e.target.value);
                          setFormData({...formData, videos: nv});
                        }} />
                       {vid.youtube_id && <div className="text-[10px] text-green-500 mt-1">ID détecté: {vid.youtube_id}</div>}
                    </div>
                    <div>
                      <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-1">Titre court</label>
                      <input type="text" className="w-full bg-[#0a0d0f] border border-border rounded-sm px-3 py-2 text-sm outline-none focus:border-gold transition-colors"
                        placeholder="Titre de la vidéo" value={vid.title}
                        onChange={e => { const nv = [...formData.videos]; nv[index].title = e.target.value; setFormData({...formData, videos: nv}); }} />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-1">Description (optionnelle)</label>
                      <textarea className="w-full bg-[#0a0d0f] border border-border rounded-sm px-3 py-2 text-sm outline-none focus:border-gold transition-colors"
                        placeholder="Quelques mots sur cette vidéo..." rows={2} value={vid.description}
                        onChange={e => { const nv = [...formData.videos]; nv[index].description = e.target.value; setFormData({...formData, videos: nv}); }} />
                    </div>
                  </div>
                </div>
              ))}
              <button className="btn-ghost-gold w-full py-3 text-xs flex justify-center items-center gap-2"
                onClick={() => setFormData({...formData, videos: [...formData.videos, { youtube_id: "", title: "", description: "" }]})}><Plus size={14} /> Ajouter une vidéo</button>
            </div>
          </div>

          {/* TEMPS FORTS */}
          <div className="glass-strong p-6 rounded-sm border border-border space-y-4">
            <h2 className="text-xl font-display text-gold flex items-center gap-2"><Clock size={20} /> Temps Forts (Timeline)</h2>
            <div className="space-y-6">
              {formData.highlights.map((hl, index) => (
                <div key={index} className="bg-black/20 p-5 rounded-sm border border-border/50 relative">
                  <div className="absolute top-4 right-4">
                    <button className="bg-red-500/10 text-red-500 p-2 rounded-sm hover:bg-red-500/20 transition-colors"
                      onClick={() => { const nh = formData.highlights.filter((_, i) => i !== index); setFormData({...formData, highlights: nh}); }}><Trash2 size={16} /></button>
                  </div>
                  <h3 className="text-xs font-bold text-gold mb-4 uppercase tracking-widest">Temps Fort #{index + 1}</h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-1">Heure / Moment</label>
                      <input type="text" className="w-full bg-[#0a0d0f] border border-border rounded-sm px-3 py-2 text-sm outline-none focus:border-gold transition-colors" placeholder="ex: 20:00 ou Matin"
                        value={hl.time} onChange={e => { const nh = [...formData.highlights]; nh[index].time = e.target.value; setFormData({...formData, highlights: nh}); }} />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-1">Titre</label>
                      <input type="text" className="w-full bg-[#0a0d0f] border border-border rounded-sm px-3 py-2 text-sm outline-none focus:border-gold transition-colors" placeholder="Cocktail de bienvenue"
                        value={hl.title} onChange={e => { const nh = [...formData.highlights]; nh[index].title = e.target.value; setFormData({...formData, highlights: nh}); }} />
                    </div>
                    <div className="md:col-span-1">
                      <ImageUpload label="Image (optionnel)" value={hl.image_url} onChange={val => { const nh = [...formData.highlights]; nh[index].image_url = val; setFormData({...formData, highlights: nh}); }} />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-1">Description</label>
                      <textarea className="w-full bg-[#0a0d0f] border border-border rounded-sm px-3 py-2 text-sm outline-none focus:border-gold transition-colors" placeholder="Que s'est-il passé ?" rows={2}
                        value={hl.description} onChange={e => { const nh = [...formData.highlights]; nh[index].description = e.target.value; setFormData({...formData, highlights: nh}); }} />
                    </div>
                  </div>
                </div>
              ))}
              <button className="btn-ghost-gold w-full py-3 text-xs flex justify-center items-center gap-2"
                onClick={() => setFormData({...formData, highlights: [...formData.highlights, { time: "", title: "", description: "", image_url: "" }]})}><Plus size={14} /> Ajouter un temps fort</button>
            </div>
          </div>

          {/* TEMOIGNAGES */}
          <div className="glass-strong p-6 rounded-sm border border-border space-y-4">
            <h2 className="text-xl font-display text-gold flex items-center gap-2"><Quote size={20} /> Témoignages spécifiques</h2>
            <div className="space-y-6">
              {formData.testimonials.map((testi, index) => (
                <div key={index} className="bg-black/20 p-5 rounded-sm border border-border/50 relative">
                  <div className="absolute top-4 right-4">
                    <button className="bg-red-500/10 text-red-500 p-2 rounded-sm hover:bg-red-500/20 transition-colors"
                      onClick={() => { const nt = formData.testimonials.filter((_, i) => i !== index); setFormData({...formData, testimonials: nt}); }}><Trash2 size={16} /></button>
                  </div>
                  <h3 className="text-xs font-bold text-gold mb-4 uppercase tracking-widest">Témoignage #{index + 1}</h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-1">Nom complet</label>
                      <input type="text" className="w-full bg-[#0a0d0f] border border-border rounded-sm px-3 py-2 text-sm outline-none focus:border-gold transition-colors" placeholder="Jean Dupont"
                        value={testi.name} onChange={e => { const nt = [...formData.testimonials]; nt[index].name = e.target.value; setFormData({...formData, testimonials: nt}); }} />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-1">Rôle / Entreprise</label>
                      <input type="text" className="w-full bg-[#0a0d0f] border border-border rounded-sm px-3 py-2 text-sm outline-none focus:border-gold transition-colors" placeholder="CEO chez..."
                        value={testi.role} onChange={e => { const nt = [...formData.testimonials]; nt[index].role = e.target.value; setFormData({...formData, testimonials: nt}); }} />
                    </div>
                    <div className="md:col-span-1">
                      <ImageUpload label="Photo profil (optionnel)" value={testi.image_url} onChange={val => { const nt = [...formData.testimonials]; nt[index].image_url = val; setFormData({...formData, testimonials: nt}); }} />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-1">Citation (Avis)</label>
                      <textarea className="w-full bg-[#0a0d0f] border border-border rounded-sm px-3 py-2 text-sm font-serif italic outline-none focus:border-gold transition-colors" placeholder="« Un événement exceptionnel... »" rows={3}
                        value={testi.quote} onChange={e => { const nt = [...formData.testimonials]; nt[index].quote = e.target.value; setFormData({...formData, testimonials: nt}); }} />
                    </div>
                  </div>
                </div>
              ))}
              <button className="btn-ghost-gold w-full py-3 text-xs flex justify-center items-center gap-2"
                onClick={() => setFormData({...formData, testimonials: [...formData.testimonials, { name: "", role: "", quote: "", image_url: "" }]})}><Plus size={14} /> Ajouter un témoignage</button>
            </div>
          </div>

          {/* SOUVENIRS / MOT DE LA FIN */}
          <div className="glass-strong p-6 rounded-sm border border-border space-y-4">
            <h2 className="text-xl font-display text-gold flex items-center gap-2"><Award size={20} /> Souvenir / Mot de la fin</h2>
            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-2">Citation marquante (ex: du CEO)</label>
                <textarea className="w-full bg-[#0a0d0f] border border-border rounded-sm px-4 py-3 text-sm" rows={3}
                  value={formData.souvenirs.quote} onChange={e => setFormData({...formData, souvenirs: {...formData.souvenirs, quote: e.target.value}})} />
              </div>
              <div>
                <label className="block text-xs text-slate-700 dark:text-slate-200 font-medium mb-2">Chiffre/Fait clé additionnel</label>
                <textarea className="w-full bg-[#0a0d0f] border border-border rounded-sm px-4 py-3 text-sm" rows={3}
                  value={formData.souvenirs.key_figures} onChange={e => setFormData({...formData, souvenirs: {...formData.souvenirs, key_figures: e.target.value}})} />
              </div>
            </div>
          </div>

          <div className="sticky bottom-8 flex justify-end">
            <button 
              className="btn-gold px-8 py-3 rounded-sm flex items-center gap-2 font-bold shadow-lg shadow-gold/20"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
              {saveMutation.isPending ? "Sauvegarde..." : "Sauvegarder le Replay"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
