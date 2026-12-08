
/**
 * pages.config.js - Page routing configuration
 */

import Dashboard from './pages/Dashboard';
import Products from './pages/Products';
import POS from './pages/POS';
import Movements from './pages/Movements';
import Suppliers from './pages/Suppliers';
import Customers from './pages/Customers';
import CustomerTransactions from './pages/CustomerTransactions';
import __Layout from './Layout.jsx';

export const PAGES = {
    "Dashboard": Dashboard,
    "Products": Products,
    "POS": POS,
    "Movements": Movements,
    "Suppliers": Suppliers,
    "Customers": Customers,
    "CustomerTransactions": CustomerTransactions,
};

export const pagesConfig = {
    mainPage: "Dashboard",
    Pages: PAGES,
    Layout: __Layout,
};
