import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import axios from "axios";
import { 
  Antenna, ArrowLeft, Trash2, FileDown, Calendar, Radio, Ruler
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export default function SavedDesigns() {
  const [designs, setDesigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const fetchDesigns = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/designs`);
      setDesigns(response.data);
    } catch (error) {
      toast.error("Failed to load designs");
      console.error(error);
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteDesign = useCallback(async (id) => {
    try {
      await axios.delete(`${API}/designs/${id}`);
      setDesigns(prev => prev.filter(d => d.id !== id));
      toast.success("Design deleted");
    } catch (error) {
      toast.error("Failed to delete design");
      console.error(error);
    }
  }, []);

  useEffect(() => {
    fetchDesigns();
  }, [fetchDesigns]);

  const getTypeColor = (type) => {
    switch (type) {
      case 'yagi': return 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30';
      case 'dipole': return 'bg-amber-500/20 text-amber-400 border-amber-500/30';
      case 'quad': return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
      case 'log-periodic': return 'bg-purple-500/20 text-purple-400 border-purple-500/30';
      default: return 'bg-muted text-muted-foreground';
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="h-16 border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-[1400px] mx-auto px-4 h-full flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" asChild data-testid="back-btn">
              <Link to="/">
                <ArrowLeft className="w-5 h-5" />
              </Link>
            </Button>
            <div className="flex items-center gap-3">
              <Antenna className="w-8 h-8 text-primary" />
              <h1 className="text-2xl font-heading font-bold tracking-tight uppercase">
                Saved Designs
              </h1>
            </div>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-[1400px] mx-auto p-4 md:p-6">
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="text-muted-foreground font-mono">Loading designs...</div>
          </div>
        ) : designs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-center">
            <img 
              src="https://images.unsplash.com/photo-1724689830597-4374001ccc6b?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAzNDR8MHwxfHNlYXJjaHw0fHxyYWRpbyUyMGFudGVubmElMjB0b3dlciUyMHN1bnNldHxlbnwwfHx8fDE3NzE5NjMyOTV8MA&ixlib=rb-4.1.0&q=85"
              alt="No designs"
              className="w-48 h-48 object-cover rounded-lg opacity-50 mb-6"
            />
            <h2 className="text-xl font-heading text-muted-foreground mb-2">No Saved Designs</h2>
            <p className="text-sm text-muted-foreground mb-4">Create your first antenna design to get started</p>
            <Button asChild className="glow-primary" data-testid="create-first-design-btn">
              <Link to="/">Create Design</Link>
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {designs.map((design) => (
              <Card 
                key={design.id} 
                className="border-border/40 hover:border-primary/50 transition-colors group cursor-pointer"
                data-testid={`design-card-${design.id}`}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <CardTitle className="font-heading text-lg">{design.name}</CardTitle>
                      <CardDescription className="text-xs mt-1">
                        {design.description || "No description"}
                      </CardDescription>
                    </div>
                    <Badge variant="outline" className={getTypeColor(design.antenna_type)}>
                      {design.antenna_type}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="flex items-center gap-1 text-muted-foreground">
                        <Radio className="w-3 h-3" />
                        <span className="font-mono">{design.frequency} MHz</span>
                      </div>
                      <div className="flex items-center gap-1 text-muted-foreground">
                        <Ruler className="w-3 h-3" />
                        <span className="font-mono">{design.wires?.length || 0} elem</span>
                      </div>
                      <div className="flex items-center gap-1 text-muted-foreground">
                        <Calendar className="w-3 h-3" />
                        <span className="font-mono">
                          {new Date(design.created_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex gap-2 pt-2">
                      <Button 
                        variant="secondary" 
                        size="sm" 
                        className="flex-1"
                        onClick={() => {
                          // TODO: Load design into editor
                          toast.info("Loading design...");
                          navigate("/");
                        }}
                        data-testid={`load-design-${design.id}-btn`}
                      >
                        Open
                      </Button>
                      
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button 
                            variant="ghost" 
                            size="icon"
                            className="text-destructive hover:text-destructive"
                            data-testid={`delete-design-${design.id}-btn`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle className="font-heading">Delete Design?</AlertDialogTitle>
                            <AlertDialogDescription>
                              This will permanently delete "{design.name}". This action cannot be undone.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction 
                              onClick={() => deleteDesign(design.id)}
                              className="bg-destructive hover:bg-destructive/90"
                              data-testid={`confirm-delete-${design.id}-btn`}
                            >
                              Delete
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
