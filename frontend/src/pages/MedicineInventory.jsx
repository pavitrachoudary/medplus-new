import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Pill,
    Plus,
    Search,
    Filter,
    AlertTriangle,
    Clock,
    Package,
    Shield,
    Edit,
    Trash2,
    Eye
} from 'lucide-react';
import axios from 'axios';

const MedicineInventory = () => {
    const navigate = useNavigate();
    const [medicines, setMedicines] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('All');
    const [selectedFilter, setSelectedFilter] = useState('all');
    const [stats, setStats] = useState(null);

    const categories = [
        'All', 'Analgesics', 'Antibiotics', 'Antivirals', 'Antifungals',
        'Antihistamines', 'Antipyretics', 'Cardiovascular', 'Dermatology',
        'Diabetes', 'Gastrointestinal', 'Respiratory', 'Vitamins & Supplements'
    ];

    const filters = [
        { value: 'all', label: 'All Medicines', icon: Package },
        { value: 'low-stock', label: 'Low Stock', icon: AlertTriangle },
        { value: 'expiring', label: 'Expiring Soon', icon: Clock },
        { value: 'prescription', label: 'Prescription Required', icon: Shield }
    ];

    useEffect(() => {
        fetchMedicines();
        fetchStats();
    }, [selectedCategory, selectedFilter, searchQuery]);

    const fetchMedicines = async () => {
        try {
            setLoading(true);
            const token = localStorage.getItem('token');
            const params = new URLSearchParams();

            if (selectedCategory !== 'All') params.append('category', selectedCategory);
            if (selectedFilter !== 'all') params.append('filter', selectedFilter);
            if (searchQuery) params.append('search', searchQuery);

            const response = await axios.get(
                `${process.env.REACT_APP_API_URL || 'http://localhost:5000'}/api/medicines?${params}`,
                { headers: { Authorization: `Bearer ${token}` } }
            );

            if (response.data.success) {
                setMedicines(response.data.data);
            }
        } catch (error) {
            console.error('Fetch medicines error:', error);
        } finally {
            setLoading(false);
        }
    };

    const fetchStats = async () => {
        try {
            const token = localStorage.getItem('token');
            const response = await axios.get(
                `${process.env.REACT_APP_API_URL || 'http://localhost:5000'}/api/medicines/stats`,
                { headers: { Authorization: `Bearer ${token}` } }
            );

            if (response.data.success) {
                setStats(response.data.data);
            }
        } catch (error) {
            console.error('Fetch stats error:', error);
        }
    };

    const getExpiryBadge = (medicine) => {
        if (!medicine.expiry_date) return null;

        const daysUntilExpiry = medicine.days_until_expiry;

        if (daysUntilExpiry < 0) {
            return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-800">EXPIRED</span>;
        } else if (daysUntilExpiry <= 30) {
            return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-orange-100 text-orange-800">Expires in {daysUntilExpiry}d</span>;
        }
        return null;
    };

    return (
        <div className="min-h-screen bg-gray-50 p-6">
            {/* Header */}
            <div className="mb-8">
                <div className="flex items-center justify-between mb-4">
                    <div>
                        <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3">
                            <div className="w-12 h-12 bg-blue-500 rounded-xl flex items-center justify-center">
                                <Pill className="w-7 h-7 text-white" />
                            </div>
                            Medicine Inventory
                        </h1>
                        <p className="text-gray-600 mt-2">Manage your pharmacy's medicine stock</p>
                    </div>
                    <button
                        onClick={() => navigate('/add-medicine')}
                        className="flex items-center gap-2 px-6 py-3 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors shadow-lg"
                    >
                        <Plus className="w-5 h-5" />
                        Add Medicine
                    </button>
                </div>

                {/* Stats Cards */}
                {stats && (
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                        <div className="bg-white p-4 rounded-lg shadow">
                            <div className="flex items-center justify-between">
                                <div>
                                    <p className="text-sm text-gray-600">Total Medicines</p>
                                    <p className="text-2xl font-bold text-gray-900">{stats.total_medicines}</p>
                                </div>
                                <Package className="w-10 h-10 text-blue-500" />
                            </div>
                        </div>
                        <div className="bg-white p-4 rounded-lg shadow">
                            <div className="flex items-center justify-between">
                                <div>
                                    <p className="text-sm text-gray-600">Low Stock</p>
                                    <p className="text-2xl font-bold text-orange-600">{stats.low_stock}</p>
                                </div>
                                <AlertTriangle className="w-10 h-10 text-orange-500" />
                            </div>
                        </div>
                        <div className="bg-white p-4 rounded-lg shadow">
                            <div className="flex items-center justify-between">
                                <div>
                                    <p className="text-sm text-gray-600">Expiring Soon</p>
                                    <p className="text-2xl font-bold text-red-600">{stats.expiring_soon}</p>
                                </div>
                                <Clock className="w-10 h-10 text-red-500" />
                            </div>
                        </div>
                        <div className="bg-white p-4 rounded-lg shadow">
                            <div className="flex items-center justify-between">
                                <div>
                                    <p className="text-sm text-gray-600">Inventory Value</p>
                                    <p className="text-2xl font-bold text-green-600">₹{parseFloat(stats.total_inventory_value).toFixed(0)}</p>
                                </div>
                                <Package className="w-10 h-10 text-green-500" />
                            </div>
                        </div>
                    </div>
                )}

                {/* Search and Filters */}
                <div className="bg-white p-4 rounded-lg shadow mb-6">
                    <div className="flex flex-col md:flex-row gap-4">
                        {/* Search */}
                        <div className="flex-1 relative">
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                            <input
                                type="text"
                                placeholder="Search medicines by name, generic name, or manufacturer..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                            />
                        </div>

                        {/* Category Filter */}
                        <select
                            value={selectedCategory}
                            onChange={(e) => setSelectedCategory(e.target.value)}
                            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        >
                            {categories.map(cat => (
                                <option key={cat} value={cat}>{cat}</option>
                            ))}
                        </select>
                    </div>

                    {/* Filter Buttons */}
                    <div className="flex gap-2 mt-4 flex-wrap">
                        {filters.map(filter => {
                            const Icon = filter.icon;
                            return (
                                <button
                                    key={filter.value}
                                    onClick={() => setSelectedFilter(filter.value)}
                                    className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${selectedFilter === filter.value
                                            ? 'bg-blue-500 text-white'
                                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                        }`}
                                >
                                    <Icon className="w-4 h-4" />
                                    {filter.label}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Medicine List */}
            {loading ? (
                <div className="text-center py-12">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"></div>
                    <p className="mt-4 text-gray-600">Loading medicines...</p>
                </div>
            ) : medicines.length === 0 ? (
                <div className="bg-white rounded-lg shadow p-12 text-center">
                    <Pill className="w-16 h-16 text-gray-400 mx-auto mb-4" />
                    <h3 className="text-xl font-semibold text-gray-900 mb-2">No medicines found</h3>
                    <p className="text-gray-600 mb-6">Start by adding your first medicine to the inventory</p>
                    <button
                        onClick={() => navigate('/add-medicine')}
                        className="px-6 py-3 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
                    >
                        Add Medicine
                    </button>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {medicines.map(medicine => (
                        <div key={medicine._id} className="bg-white rounded-lg shadow hover:shadow-lg transition-shadow p-6">
                            {/* Header */}
                            <div className="flex items-start justify-between mb-4">
                                <div className="flex-1">
                                    <h3 className="text-lg font-bold text-gray-900 mb-1">{medicine.medicine_name}</h3>
                                    <p className="text-sm text-gray-600">Generic: {medicine.generic_name}</p>
                                </div>
                                {medicine.prescription_required && (
                                    <Shield className="w-5 h-5 text-blue-500" title="Prescription Required" />
                                )}
                            </div>

                            {/* Details */}
                            <div className="space-y-2 mb-4">
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-600">Category:</span>
                                    <span className="font-medium text-gray-900">{medicine.category}</span>
                                </div>
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-600">Manufacturer:</span>
                                    <span className="font-medium text-gray-900">{medicine.manufacturer}</span>
                                </div>
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-600">Batch:</span>
                                    <span className="font-medium text-gray-900">{medicine.batch_number}</span>
                                </div>
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-600">Stock:</span>
                                    <span className={`font-bold ${medicine.is_low_stock ? 'text-orange-600' : 'text-green-600'}`}>
                                        {medicine.quantity_available} {medicine.unit}
                                    </span>
                                </div>
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-600">Price:</span>
                                    <span className="font-bold text-blue-600">₹{medicine.selling_price}</span>
                                </div>
                            </div>

                            {/* Badges */}
                            <div className="flex gap-2 mb-4 flex-wrap">
                                {medicine.is_expired && (
                                    <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-800">
                                        EXPIRED
                                    </span>
                                )}
                                {!medicine.is_expired && getExpiryBadge(medicine)}
                                {medicine.is_low_stock && !medicine.is_out_of_stock && (
                                    <span className="px-2 py-1 text-xs font-semibold rounded-full bg-orange-100 text-orange-800">
                                        Low Stock
                                    </span>
                                )}
                                {medicine.is_out_of_stock && (
                                    <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-800">
                                        Out of Stock
                                    </span>
                                )}
                            </div>

                            {/* Actions */}
                            <div className="flex gap-2">
                                <button className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors">
                                    <Eye className="w-4 h-4" />
                                    View
                                </button>
                                <button className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-green-50 text-green-600 rounded-lg hover:bg-green-100 transition-colors">
                                    <Edit className="w-4 h-4" />
                                    Edit
                                </button>
                            </div>

                            {/* Disclaimer for expired */}
                            {medicine.is_expired && (
                                <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                                    <p className="text-xs text-red-800 font-medium">
                                        🚫 This medicine has expired and cannot be sold
                                    </p>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}

            {/* Medical Disclaimer */}
            <div className="mt-8 bg-yellow-50 border border-yellow-200 rounded-lg p-6">
                <h4 className="font-bold text-yellow-900 mb-2">⚠️ MEDICAL DISCLAIMER</h4>
                <p className="text-sm text-yellow-800">
                    This application provides general medicine information only and is not a substitute for professional medical advice,
                    diagnosis, or treatment. Always seek the advice of your physician or other qualified health provider with any questions
                    you may have regarding a medical condition.
                </p>
            </div>
        </div>
    );
};

export default MedicineInventory;
